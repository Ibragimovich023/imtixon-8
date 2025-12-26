import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class FilterDto {
  @ApiPropertyOptional({
    type: String,
    example: 'elementary',
    description: "Level (Teacher)",
  })
  @IsString()
  @IsOptional()
  level?: string;

  @ApiPropertyOptional({
    type: String,
    example: 'biology',
    description: "Level (Teacher)",
  })
  @IsString()
  @IsOptional()
  specification?: string;
}
