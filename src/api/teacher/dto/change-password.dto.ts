import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsStrongPassword } from 'class-validator';

export class ChangePasswordDto {
  @ApiProperty({
    description: 'Current user password',
    example: 'CurrentP@ssw0rd123',
  })
  @IsNotEmpty()
  @IsStrongPassword()
  currentPassword: string;

  @ApiProperty({
    description: 'New user password',
    example: 'NewStr0ngP@ss!',
  })
  @IsNotEmpty()
  @IsStrongPassword()
  newPassword: string;
}
