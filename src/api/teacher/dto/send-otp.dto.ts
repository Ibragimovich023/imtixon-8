import { IsEmail, IsNotEmpty, IsString, Matches, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class SendOtpDto {
  @ApiProperty({
    example: 'shahbozqochqorboyev@gmail.com',
    description: 'Email used for Google sign-in',
  })
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @ApiProperty({ 
    example: '+998910112309', 
    description: 'Phone number' 
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\+?[1-9]\d{1,14}$/)
  phoneNumber: string;

  @ApiProperty({
    example: 'Password001!',
    description: 'New password for the website',
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(8)
  password: string;
}
