import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { rm, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { DrizzleService } from '../../providers/drizzle/drizzle.service';
import { InvitationsService } from '../invitations/invitations.service';
import {
  libraries,
  libraryClients,
  photos,
  starHistory,
  stars,
  users,
} from '../../providers/drizzle/schema/schema';
import {
  ResendService,
  clientSelectionEmailHtml,
  photographerSelectionEmailHtml,
} from '../../providers/resend/resend.service';
import type { AuthUser } from '../../shared/types';
import type { CreateLibraryDto, UpdateLibraryDto } from './dto/libraries.dto';

@Injectable()
export class LibrariesService {
  private readonly storagePath: string;
  constructor(
    private readonly drizzle: DrizzleService,
    private readonly resend: ResendService,
    private readonly config: ConfigService,
    private readonly invitations: InvitationsService,
  ) {
    this.storagePath = config.get<string>('STORAGE_PATH') ?? 'storage';
  }

  private frontendBase(): string {
    return (
      this.config.get<string>('FRONTEND_OAUTH_REDIRECT')?.replace('/oauth/callback', '') ??
      this.config.get<string>('PUBLIC_URL') ??
      ''
    );
  }

  async submitSelection(libraryId: string, user: AuthUser) {
    if (!(await this.drizzle.canAccessLibrary(libraryId, user.id))) {
      throw new ForbiddenException('no access to this library');
    }
    const lib = await this.drizzle.requireLibrary(libraryId);
    const photographer = await this.drizzle.requireUser(lib.photographerId);
    const link = `${this.frontendBase()}/libraries/${libraryId}`;

    if (user.role === 'photographer' || user.role === 'admin') {
      const clients = await this.drizzle.db
        .select({ email: users.email, name: users.name })
        .from(libraryClients)
        .innerJoin(users, eq(users.id, libraryClients.clientId))
        .where(eq(libraryClients.libraryId, libraryId));

      await Promise.allSettled(
        clients.map((c) =>
          this.resend.send({
            to: c.email,
            subject: `${photographer.name} sent you a new selection in ${lib.name}`,
            html: photographerSelectionEmailHtml({
              clientName: c.name,
              photographerName: photographer.name,
              libraryName: lib.name,
              link,
            }),
          }),
        ),
      );
      return { notified: clients.length };
    }

    const photoIdsRows = await this.drizzle.db
      .select({ id: photos.id })
      .from(photos)
      .where(eq(photos.libraryId, libraryId));
    const photoIds = photoIdsRows.map((p) => p.id);
    const total = photoIds.length;

    let selectedCount = 0;
    if (photoIds.length > 0) {
      const rows = await this.drizzle.db
        .select({ count: sql<number>`count(*)::int` })
        .from(stars)
        .where(
          and(
            eq(stars.userId, user.id),
            inArray(stars.photoId, photoIds),
            sql`${stars.value} > 0`,
          ),
        );
      selectedCount = rows[0]?.count ?? 0;
    }

    if (lib.selectionLimit !== null && selectedCount > lib.selectionLimit) {
      throw new BadRequestException(
        `you selected ${selectedCount} photos but the limit is ${lib.selectionLimit}`,
      );
    }

    await this.resend.send({
      to: photographer.email,
      subject: `${user.name} selected ${selectedCount}/${total} photos in ${lib.name}`,
      html: clientSelectionEmailHtml({
        photographerName: photographer.name,
        clientName: user.name,
        libraryName: lib.name,
        selectedCount,
        totalCount: total,
        link,
      }),
    });

    return { notified: 1, selectedCount, totalCount: total };
  }

  async list(user: AuthUser) {
    const db = this.drizzle.db;
    const baseSelect = {
      id: libraries.id,
      name: libraries.name,
      photographerId: libraries.photographerId,
      photographerName: users.name,
      shootDate: libraries.shootDate,
      selectionLimit: libraries.selectionLimit,
      createdAt: libraries.createdAt,
      updatedAt: libraries.updatedAt,
    };

    if (user.role === 'admin' || user.role === 'photographer') {
      return db
        .select(baseSelect)
        .from(libraries)
        .innerJoin(users, eq(users.id, libraries.photographerId))
        .where(eq(libraries.photographerId, user.id));
    }
    return db
      .select(baseSelect)
      .from(libraries)
      .innerJoin(users, eq(users.id, libraries.photographerId))
      .innerJoin(libraryClients, eq(libraryClients.libraryId, libraries.id))
      .where(eq(libraryClients.clientId, user.id));
  }

  async get(id: string, user: AuthUser) {
    if (!(await this.drizzle.canAccessLibrary(id, user.id))) {
      throw new ForbiddenException('no access to this library');
    }
    const [row] = await this.drizzle.db
      .select({
        id: libraries.id,
        name: libraries.name,
        photographerId: libraries.photographerId,
        photographerName: users.name,
        shootDate: libraries.shootDate,
        selectionLimit: libraries.selectionLimit,
        createdAt: libraries.createdAt,
        updatedAt: libraries.updatedAt,
      })
      .from(libraries)
      .innerJoin(users, eq(users.id, libraries.photographerId))
      .where(eq(libraries.id, id))
      .limit(1);
    if (!row) throw new NotFoundException('library not found');
    return row;
  }

  async create(user: AuthUser, dto: CreateLibraryDto) {
    if (user.role !== 'admin' && user.role !== 'photographer') {
      throw new ForbiddenException('only photographers can create libraries');
    }
    const [row] = await this.drizzle.db
      .insert(libraries)
      .values({
        name: dto.name,
        photographerId: user.id,
        shootDate: dto.shootDate ? new Date(dto.shootDate) : null,
        selectionLimit: dto.selectionLimit ?? null,
      })
      .returning();
    if (!row) throw new BadRequestException('create failed');
    return row;
  }

  async update(id: string, user: AuthUser, dto: UpdateLibraryDto) {
    await this.assertOwner(id, user);
    const patch: Partial<typeof libraries.$inferInsert> = { updatedAt: new Date() };
    if (dto.name !== undefined) patch.name = dto.name;
    if (dto.shootDate !== undefined) patch.shootDate = new Date(dto.shootDate);
    if (dto.selectionLimit !== undefined) patch.selectionLimit = dto.selectionLimit;
    const [row] = await this.drizzle.db
      .update(libraries)
      .set(patch)
      .where(eq(libraries.id, id))
      .returning();
    if (!row) throw new NotFoundException('library not found');
    return row;
  }

  async remove(id: string, user: AuthUser) {
    await this.assertOwner(id, user);
    const photoRows = await this.drizzle.db
      .select({ originalPath: photos.originalPath, thumbnailPath: photos.thumbnailPath })
      .from(photos)
      .where(eq(photos.libraryId, id));

    await this.drizzle.db.delete(libraries).where(eq(libraries.id, id));

    await Promise.allSettled(
      photoRows.flatMap((p) => [unlink(p.originalPath), unlink(p.thumbnailPath)]),
    );
    await Promise.allSettled([
      rm(join(this.storagePath, 'originals', id), { recursive: true, force: true }),
      rm(join(this.storagePath, 'thumbnails', id), { recursive: true, force: true }),
    ]);
    return { deleted: true };
  }

  async grantClient(id: string, clientId: string, user: AuthUser) {
    await this.assertOwner(id, user);
    const client = await this.drizzle.requireUser(clientId);
    if (client.role !== 'client') {
      throw new BadRequestException('target user is not a client');
    }
    const inserted = await this.drizzle.db
      .insert(libraryClients)
      .values({ libraryId: id, clientId })
      .onConflictDoNothing()
      .returning({ libraryId: libraryClients.libraryId });
    return { granted: true, alreadyMember: inserted.length === 0 };
  }

  async revokeClient(id: string, clientId: string, user: AuthUser) {
    await this.assertOwner(id, user);

    const photoRows = await this.drizzle.db
      .select({ id: photos.id })
      .from(photos)
      .where(eq(photos.libraryId, id));
    const photoIds = photoRows.map((p) => p.id);

    let clearedStars = 0;
    if (photoIds.length > 0) {
      const deletedStars = await this.drizzle.db
        .delete(stars)
        .where(and(eq(stars.userId, clientId), inArray(stars.photoId, photoIds)))
        .returning({ photoId: stars.photoId });
      clearedStars = deletedStars.length;

      await this.drizzle.db
        .delete(starHistory)
        .where(
          and(eq(starHistory.userId, clientId), inArray(starHistory.photoId, photoIds)),
        );
    }

    await this.drizzle.db
      .delete(libraryClients)
      .where(and(eq(libraryClients.libraryId, id), eq(libraryClients.clientId, clientId)));

    return { revoked: true, clearedStars };
  }

  async listClients(id: string, user: AuthUser) {
    await this.assertOwner(id, user);
    const registered = await this.drizzle.db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        grantedAt: libraryClients.grantedAt,
      })
      .from(libraryClients)
      .innerJoin(users, eq(users.id, libraryClients.clientId))
      .where(eq(libraryClients.libraryId, id));

    const pending = await this.invitations.pendingLibraryMembers(id);

    return {
      members: registered.map((r) => ({ ...r, status: 'registered' as const })),
      pending: pending.map((p) => ({
        invitationId: p.invitationId,
        email: p.email,
        name: p.name,
        grantedAt: p.createdAt,
        status: 'pending' as const,
      })),
    };
  }

  private async assertOwner(libraryId: string, user: AuthUser) {
    const lib = await this.drizzle.requireLibrary(libraryId);
    if (lib.photographerId !== user.id) {
      throw new ForbiddenException('not your library');
    }
    return lib;
  }
}
