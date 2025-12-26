import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { LessonStatus } from 'src/common/enum/index.enum';

export class CreateLessonDto {
  @ApiProperty({
    example: 'Russian',
    description: 'Lesson name',
    minLength: 2,
    maxLength: 200,
  })
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(200)
  name: string;

  @ApiProperty({
    example: '2025-12-31T10:00:00Z',
    description: 'Lesson start time in ISO string format',
  })
  @IsDateString()
  @IsNotEmpty()
  startTime: string;

  @ApiProperty({
    example: '2025-12-31T11:00:00Z',
    description: 'Lesson end time in ISO string format',
  })
  @IsDateString()
  @IsNotEmpty()
  endTime: string;

  @ApiProperty({
    example: 50000,
    description: 'Lesson price (in UZS)',
    minimum: 0,
  })
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsNotEmpty()
  @Min(0)
  price: number;

  @ApiPropertyOptional({
    enum: LessonStatus,
    description: 'Lesson status',
    default: LessonStatus.AVAILABLE,
  })
  @IsEnum(LessonStatus)
  @IsOptional()
  status?: LessonStatus;

  @ApiPropertyOptional({
    example: false,
    description: 'Whether the lesson is paid or not',
    default: false,
  })
  @IsBoolean()
  @IsOptional()
  isPaid?: boolean;
}
