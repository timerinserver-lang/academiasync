import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AllowUnverified } from '../common/decorators/allow-unverified.decorator';
import {
  toUploadedFileMeta,
  verificationProofMulterOptions,
} from '../submissions/multer.config';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private service: AuthService) {}

  @Get('registration-policy')
  registrationPolicy() {
    return this.service.getRegistrationPolicy();
  }

  @Post('verification-proof')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', verificationProofMulterOptions))
  uploadProof(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('No file uploaded. Attach a PDF or image using field "file".');
    }
    return toUploadedFileMeta(file);
  }

  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.service.register(dto);
  }

  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.service.login(dto);
  }

  @Post('refresh')
  refresh(@Body() body: any) {
    return this.service.refresh(body?.refresh_token || body?.refreshToken);
  }

  @Post('logout')
  logout(@Body() body: any) {
    return this.service.logout(body?.refresh_token || body?.refreshToken);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @AllowUnverified()
  @Get('me')
  me(@CurrentUser() user: any) {
    return this.service.me(user.sub);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @AllowUnverified()
  @Patch('verification-proof')
  updateProof(@CurrentUser() user: any, @Body() dto: any) {
    return this.service.updateVerificationProof(user.sub, dto);
  }
}
