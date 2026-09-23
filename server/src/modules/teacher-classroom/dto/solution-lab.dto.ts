import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export const SOLUTION_LAB_PRESETS = ['same-call', 'two-pass', 'named-in-prose'] as const;
export type SolutionLabPreset = (typeof SOLUTION_LAB_PRESETS)[number];

export class SolutionLabSolveDto {
  @IsString()
  @MinLength(8)
  @MaxLength(80)
  questionId!: string;

  @IsIn(SOLUTION_LAB_PRESETS)
  preset!: SolutionLabPreset;

  @IsString()
  @MinLength(20)
  @MaxLength(24000)
  instructions!: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.5)
  @Max(20)
  maxMarks?: number;
}

export class SolutionLabConceptDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  @IsString()
  @MaxLength(400)
  whyUsed!: string;
}

export class SolutionLabMessageDto {
  @IsIn(['user', 'assistant'])
  role!: 'user' | 'assistant';

  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  text!: string;
}

export class SolutionLabDiscussDto {
  @IsString()
  @MinLength(1)
  @MaxLength(20000)
  questionText!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(20000)
  solution!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  finalAnswer?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  keyIdea?: string;

  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => SolutionLabConceptDto)
  concepts!: SolutionLabConceptDto[];

  @IsOptional()
  @IsString()
  @MaxLength(200)
  tappedConcept?: string;

  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => SolutionLabMessageDto)
  messages!: SolutionLabMessageDto[];
}
