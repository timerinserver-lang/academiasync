import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator';

export class RegisterDto {
  @ApiProperty({ example: 'student@example.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'Password123!' })
  @IsString()
  @MinLength(8)
  password!: string;

  @ApiPropertyOptional({ example: 'Jane' })
  @IsOptional()
  @IsString()
  firstName?: string;

  @ApiPropertyOptional({ example: 'Jane' })
  @IsOptional()
  @IsString()
  first_name?: string;

  @ApiPropertyOptional({ example: 'Doe' })
  @IsOptional()
  @IsString()
  lastName?: string;

  @ApiPropertyOptional({ example: 'Doe' })
  @IsOptional()
  @IsString()
  last_name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  institutionalId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  institutional_id?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  department?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  programOrTitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  program_or_title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  contactNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  contact_number?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  verificationProofUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  verification_proof_url?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  verificationProofName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  verification_proof_name?: string;
}
