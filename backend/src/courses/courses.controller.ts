import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CoursesService } from './courses.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Courses, Modules, Announcements & Outcomes')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('courses')
export class CoursesController {
  constructor(private service: CoursesService) {}

  @Get()
  list(@CurrentUser() actor: any) {
    return this.service.listCourses(actor);
  }

  @Post()
  @Roles('ADMIN')
  create(@Body() dto: any, @CurrentUser() actor: any) {
    return this.service.createCourse(dto, actor);
  }

  @Get(':courseId')
  getOne(
    @Param('courseId', ParseIntPipe) courseId: number,
    @CurrentUser() actor: any,
  ) {
    return this.service.getCourseDetail(courseId, actor);
  }

  @Post(':courseId/instructors')
  @Roles('ADMIN')
  assignInstructor(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Body() dto: any,
  ) {
    return this.service.assignInstructor(courseId, dto);
  }

  @Put(':courseId/instructors')
  @Roles('ADMIN')
  syncInstructors(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Body() dto: any,
  ) {
    return this.service.syncInstructors(courseId, dto);
  }

  @Delete(':courseId/instructors/:instructorId')
  @Roles('ADMIN')
  removeInstructor(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('instructorId', ParseIntPipe) instructorId: number,
  ) {
    return this.service.removeInstructor(courseId, instructorId);
  }

  @Get(':courseId/modules')
  listModules(
    @Param('courseId', ParseIntPipe) courseId: number,
    @CurrentUser() actor: any,
  ) {
    return this.service.listModules(courseId, actor);
  }

  @Post(':courseId/modules')
  @Roles('ADMIN', 'INSTRUCTOR')
  createModule(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Body() dto: any,
    @CurrentUser() actor: any,
  ) {
    return this.service.createModule(courseId, dto, actor);
  }

  @Get(':courseId/announcements')
  listAnnouncements(@Param('courseId', ParseIntPipe) courseId: number) {
    return this.service.listAnnouncements(courseId);
  }

  @Post(':courseId/announcements')
  @Roles('ADMIN', 'INSTRUCTOR')
  createAnnouncement(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Body() dto: any,
    @CurrentUser() actor: any,
  ) {
    return this.service.createAnnouncement(courseId, dto, actor);
  }

  @Get(':courseId/outcomes')
  listOutcomes(@Param('courseId', ParseIntPipe) courseId: number) {
    return this.service.listOutcomes(courseId);
  }

  @Post(':courseId/outcomes')
  @Roles('ADMIN', 'INSTRUCTOR')
  createOutcome(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Body() dto: any,
    @CurrentUser() actor: any,
  ) {
    return this.service.createOutcome(courseId, dto, actor);
  }

  @Get(':courseId/students/:studentId/co-attainment')
  coAttainment(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('studentId', ParseIntPipe) studentId: number,
    @CurrentUser() actor: any,
  ) {
    return this.service.getStudentCOAttainment(courseId, studentId, actor);
  }
}
