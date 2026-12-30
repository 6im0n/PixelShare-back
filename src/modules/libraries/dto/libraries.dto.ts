import {
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const NO_CONTROL_CHARS = /^[^\x00-\x1f\x7f]+$/;

export class CreateLibraryDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  @Matches(NO_CONTROL_CHARS, { message: 'name must not contain control characters' })
  name!: string;

  @IsOptional()
  @IsDateString()
  shootDate?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5000)
  selectionLimit?: number | null;
}

export class UpdateLibraryDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  @Matches(NO_CONTROL_CHARS, { message: 'name must not contain control characters' })
  name?: string;

  @IsOptional()
  @IsDateString()
  shootDate?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5000)
  selectionLimit?: number | null;
}

export class GrantClientDto {
  @IsUUID()
  clientId!: string;
}
