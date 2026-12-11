import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import * as fs from 'fs';
import * as path from 'path';
import { SubmissionsService } from './submissions.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import {
  LEGACY_UPLOADS_DIR,
  MIME_MAP,
  UPLOADS_DIR,
  submissionMulterOptions,
  toUploadedFileMeta,
} from './multer.config';

@ApiTags('Submissions, Attachments & Histories')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('assignments/:id/submissions')
export class AssignmentSubmissionsController {
  constructor(private service: SubmissionsService) {}

  @Get()
  @Roles('ADMIN', 'INSTRUCTOR')
  listForAssignment(
    @Param('id', ParseIntPipe) assignmentId: number,
    @CurrentUser() actor: any,
  ) {
    return this.service.listForAssignment(assignmentId, actor);
  }

  @Post()
  @Roles('STUDENT')
  @UseInterceptors(FilesInterceptor('files', 10, submissionMulterOptions))
  submit(
    @Param('id', ParseIntPipe) assignmentId: number,
    @Body() dto: any,
    @UploadedFiles() files: Express.Multer.File[] | undefined,
    @CurrentUser() actor: any,
  ) {
    return this.service.submit(assignmentId, dto, actor, files);
  }

  @Patch()
  @Roles('STUDENT')
  @UseInterceptors(FilesInterceptor('files', 10, submissionMulterOptions))
  resubmit(
    @Param('id', ParseIntPipe) assignmentId: number,
    @Body() dto: any,
    @UploadedFiles() files: Express.Multer.File[] | undefined,
    @CurrentUser() actor: any,
  ) {
    return this.service.resubmit(assignmentId, dto, actor, files);
  }
}

@ApiTags('Submissions, Attachments & Histories')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('submissions')
export class SubmissionsController {
  constructor(private service: SubmissionsService) {}

  @Post('upload')
  @Roles('STUDENT', 'INSTRUCTOR', 'ADMIN')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', submissionMulterOptions))
  uploadFile(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('No file uploaded. Attach a file using field name "file".');
    }
    return toUploadedFileMeta(file);
  }

  @Post('upload-multiple')
  @Roles('STUDENT', 'INSTRUCTOR', 'ADMIN')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FilesInterceptor('files', 10, submissionMulterOptions))
  uploadMultiple(@UploadedFiles() files: Express.Multer.File[]) {
    if (!files || files.length === 0) {
      throw new BadRequestException('No files uploaded. Attach files using field name "files".');
    }
    return {
      files: files.map(toUploadedFileMeta),
    };
  }

  @Get('mine')
  mine(@CurrentUser() actor: any) {
    return this.service.listMine(actor);
  }

  @Get(':id/histories')
  histories(@Param('id', ParseIntPipe) id: number, @CurrentUser() actor: any) {
    return this.service.getHistories(id, actor);
  }

  @Patch(':id/grade')
  @Roles('ADMIN', 'INSTRUCTOR')
  grade(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: any,
    @CurrentUser() actor: any,
  ) {
    return this.service.grade(id, dto, actor);
  }
}

@ApiTags('Submissions, Attachments & Histories')
@Controller('submissions/files')
export class SubmissionFilesController {
  @Get(':filename')
  serveFile(
    @Param('filename') rawFilename: string,
    @Query('download') download: string | undefined,
    @Query('name') originalName: string | undefined,
    @Res() res: Response,
  ) {
    const safeName = path.basename(decodeURIComponent(rawFilename || ''));
    if (!safeName || safeName === '.' || safeName === '..' || safeName.includes('..')) {
      throw new BadRequestException('Invalid file name');
    }

    const candidates = [
      path.join(UPLOADS_DIR, safeName),
      path.join(LEGACY_UPLOADS_DIR, safeName),
    ];
    const fullPath = candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
    if (!fullPath) {
      throw new NotFoundException('Uploaded submission file not found');
    }

    const ext = path.extname(safeName).toLowerCase();
    const contentType = MIME_MAP[ext] || 'application/octet-stream';
    const downloadName = (originalName || safeName).replace(/["\r\n]/g, '_');
    const isDownload = download === '1' || download === 'true';

    res.setHeader('Content-Type', contentType);
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader(
      'Content-Disposition',
      `${isDownload ? 'attachment' : 'inline'}; filename="${downloadName}"`,
    );
    return res.sendFile(fullPath);
  }
}
