import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { SearchFieldEnum } from '../enum/index.enum';

export class PaginationDto {
  @ApiPropertyOptional({
    type: String,
    example: 'John',
    description: 'Search query string',
  })
  @IsString()
  @IsOptional()
  query?: string;

  @ApiPropertyOptional({
    type: String,
    example: 'fullName',
    description: 'Field to search in',
    enum: SearchFieldEnum,
  })
  @IsEnum(SearchFieldEnum, {
    message:
      "Search field must be one of: fullName, email, specification, or description",
  })
  @IsOptional()
  search?: SearchFieldEnum;

  @ApiPropertyOptional({
    type: Number,
    example: 1,
    description: 'Page number (starting from 1)',
    default: 1,
  })
  @IsNumber({}, { message: 'Page must be a number' })
  @Type(() => Number)
  @Min(1, { message: 'Page must be at least 1' })
  @IsOptional()
  page?: number = 1;

  @ApiPropertyOptional({
    type: Number,
    example: 10,
    description: 'Number of items per page',
    default: 10,
  })
  @IsNumber({}, { message: 'Limit must be a number' })
  @Type(() => Number)
  @Min(1, { message: 'Limit must be at least 1' })
  @IsOptional()
  limit?: number = 10;
}
