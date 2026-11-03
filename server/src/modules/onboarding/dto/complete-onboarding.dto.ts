import { IsDateString, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { GRADE_LEVELS, GradeLevel } from '../../../common/enums/unit.enum';
import { USER_ROLES, RegisterRole } from '../../auth/dto/register.dto';

export const STUDENT_STREAMS = ['PCM', 'PCB', 'COMMERCE', 'ARTS'] as const;
export type StudentStream = (typeof STUDENT_STREAMS)[number];

export const SCHOOL_BOARDS = ['CBSE', 'ICSE'] as const;
export type SchoolBoard = (typeof SCHOOL_BOARDS)[number];

export class CompleteOnboardingDto {
  @IsString()
  name!: string;

  @IsString()
  @IsIn(USER_ROLES as unknown as string[])
  role!: RegisterRole;

  @IsOptional()
  @IsString()
  @IsIn(GRADE_LEVELS as unknown as string[])
  gradeLevel?: GradeLevel;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  schoolName?: string;

  @IsOptional()
  @IsString()
  @IsIn(STUDENT_STREAMS as unknown as string[])
  stream?: StudentStream;

  @IsOptional()
  @IsString()
  @IsIn(SCHOOL_BOARDS as unknown as string[])
  board?: SchoolBoard;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  promoCode?: string;

  @IsOptional()
  @IsDateString()
  examDate?: string;

  @IsOptional()
  @IsString()
  language?: string;
}
