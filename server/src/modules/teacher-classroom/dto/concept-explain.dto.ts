import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class ConceptExplainMessageDto {
  @IsIn(['user', 'assistant'])
  role!: 'user' | 'assistant';

  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  text!: string;
}

export class QuestionDoubtDto {
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  questionNumber!: string;

  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => ConceptExplainMessageDto)
  messages!: ConceptExplainMessageDto[];
}

export class ConceptExplainDto {
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  questionNumber!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  concept!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => ConceptExplainMessageDto)
  messages?: ConceptExplainMessageDto[];
}
