import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SubmissionsService } from './submissions.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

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
  submit(
    @Param('id', ParseIntPipe) assignmentId: number,
    @Body() dto: any,
    @CurrentUser() actor: any,
  ) {
    return this.service.submit(assignmentId, dto, actor);
  }

  @Patch()
  @Roles('STUDENT')
  resubmit(
    @Param('id', ParseIntPipe) assignmentId: number,
    @Body() dto: any,
    @CurrentUser() actor: any,
  ) {
    return this.service.resubmit(assignmentId, dto, actor);
  }
}

@ApiTags('Submissions, Attachments & Histories')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('submissions')
export class SubmissionsController {
  constructor(private service: SubmissionsService) {}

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
