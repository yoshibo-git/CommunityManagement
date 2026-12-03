import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsEmail, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';

const roles = ['user', 'sinh_vien', 'staff', 'admin', 'can_bo_chuc_nang', 'can_bo_khoa'];
const provisionedRoles = ['user', 'sinh_vien', 'staff', 'can_bo_chuc_nang', 'can_bo_khoa'] as const;
const statuses = ['pending_activation', 'pending_faceio', 'active', 'locked'];

export class AccountsQuery {
  @IsOptional() @IsString() @MaxLength(150) search?: string;
  @IsOptional() @IsIn(roles) role?: string;
  @IsOptional() @IsIn(statuses) status?: string;
  @IsOptional() @IsString() @MaxLength(30) type?: string;
  @IsOptional() @IsString() @MaxLength(20) faculty?: string;
  @IsOptional() @IsString() @MaxLength(20) department?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(4294967295) cohortId?: number;
  @IsOptional() @Matches(/^[1-9]\d{0,8}$/) page?: string;
  @IsOptional() @IsIn(['id', 'name', 'username', 'email']) sort?: 'id' | 'name' | 'username' | 'email';
  @IsOptional() @IsIn(['asc', 'desc']) direction?: 'asc' | 'desc';
}

export class UpdateAccountDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsString() @Matches(/\S/) @MaxLength(20) department?: string;
  @ValidateIf((_object, value) => value !== undefined) @IsBoolean() head?: boolean;
  @IsString() @Matches(/\S/) @MaxLength(150) name!: string;
  @IsEmail() @MaxLength(150) email!: string;
  @ValidateIf((_object, value) => value !== null)
  @IsString() @MaxLength(20) @Matches(/^\+?(?=[\d ().-]*\d)[\d ().-]+$/) phone!: string | null;
  @ValidateIf((_object, value) => value !== undefined)
  @IsString() @Matches(/\S/) @MaxLength(20) faculty?: string;
}

export class DeleteDepartmentDto {
  @IsIn(['faculty', 'department']) kind!: 'faculty' | 'department';
  @IsString() @Matches(/\S/) @MaxLength(20) code!: string;
}

export class CreateDepartmentDto {
  @IsIn(['faculty', 'department']) kind!: 'faculty' | 'department';
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @Matches(/\S/) @MaxLength(20) code!: string;
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @Matches(/\S/) @MaxLength(150) name!: string;
}

export class UpdateDepartmentLeadershipDto {
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @ValidateIf((_object, value) => value !== undefined)
  @IsString() @Matches(/\S/) @MaxLength(20) newCode?: string;
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @ValidateIf((_object, value) => value !== undefined)
  @IsString() @Matches(/\S/) @MaxLength(150) name?: string;
  @IsIn(['faculty', 'department']) kind!: 'faculty' | 'department';
  @IsString() @Matches(/\S/) @MaxLength(20) code!: string;
  @ValidateIf((_object, value) => value !== null) @IsInt() @Min(1) @Max(4294967295) headId!: number | null;
  @ValidateIf((_object, value) => value !== null) @IsInt() @Min(1) @Max(4294967295) deputyId!: number | null;
}

export class RenameFacultyDto {
  @IsString() @Matches(/\S/) @MaxLength(20) code!: string;
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @Matches(/\S/) @MaxLength(150) name!: string;
}

export class CreateAccountDto {
  @IsOptional() @IsString() @MaxLength(20) department?: string;
  @ValidateIf((_object, value) => value !== undefined) @IsBoolean() head?: boolean;
  @ValidateIf((_object, value) => value !== undefined) @IsIn(['head', 'deputy']) position?: 'head' | 'deputy';
  @IsString() @Matches(/^\S+$/) @MaxLength(100) username!: string;
  @IsString() @Matches(/\S/) @MaxLength(150) name!: string;
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsEmail() @MaxLength(150) email!: string;
  @IsOptional() @IsString() @MaxLength(20) faculty?: string;
  @IsIn(provisionedRoles) role!: typeof provisionedRoles[number];
}
