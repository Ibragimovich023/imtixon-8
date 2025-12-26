import { IsEmail, IsNotEmpty, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class TeacherSignInDto {
  @IsEmail()
  @IsNotEmpty()
  @ApiProperty({ example: 'shahbozqochqorboyev@gmail.com', description: 'Teacher email' })
  email: string;

  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: 'teacher123!', description: 'Teacher password' })
  password: string;
}
