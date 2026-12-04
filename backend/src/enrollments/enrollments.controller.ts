import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { EnrollmentsService } from './enrollments.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Enrollments & Course Final Grades')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('enrollments')
export class EnrollmentsController {
  constructor(private service: EnrollmentsService) {}

  @Get()
  list(@Query('course_id') courseId: string | undefined, @CurrentUser() actor: any) {
    return this.service.list(actor, courseId ? Number(courseId) : undefined);
  }

  @Post()
  create(@Body() dto: any, @CurrentUser() actor: any) {
    return this.service.requestEnrollment(dto, actor);
  }

  @Patch(':id/approve')
  @Roles('ADMIN', 'INSTRUCTOR')
  approve(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: any,
    @CurrentUser() actor: any,
  ) {
    return this.service.updateStatus(id, dto, actor);
  }

  @Patch(':id/final-grade')
  @Roles('ADMIN', 'INSTRUCTOR')
  recordFinalGrade(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: any,
    @CurrentUser() actor: any,
  ) {
    return this.service.recordFinalGrade(id, dto, actor);
  }
}
