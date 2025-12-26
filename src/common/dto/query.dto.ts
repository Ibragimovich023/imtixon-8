import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { SearchFieldEnum } from '../enum/index.enum';

export class QueryDto {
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
}
