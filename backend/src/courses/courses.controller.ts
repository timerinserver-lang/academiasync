import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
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
    @Query('section_id') sectionId: string | undefined,
    @CurrentUser() actor: any,
  ) {
    return this.service.getCourseDetail(
      courseId,
      actor,
      sectionId ? Number(sectionId) : undefined,
    );
  }

  @Patch(':courseId')
  @Roles('ADMIN', 'INSTRUCTOR')
  updateCourse(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Body() dto: any,
    @CurrentUser() actor: any,
  ) {
    return this.service.updateCourse(courseId, dto, actor);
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
    @Query('section_id') sectionId: string | undefined,
    @CurrentUser() actor: any,
  ) {
    return this.service.listModules(
      courseId,
      actor,
      sectionId ? Number(sectionId) : undefined,
    );
  }

  @Post(':courseId/modules')
  @Roles('INSTRUCTOR')
  createModule(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Body() dto: any,
    @CurrentUser() actor: any,
  ) {
    return this.service.createModule(courseId, dto, actor);
  }

  @Patch(':courseId/modules/:moduleId')
  @Roles('INSTRUCTOR')
  updateModule(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('moduleId', ParseIntPipe) moduleId: number,
    @Body() dto: any,
    @CurrentUser() actor: any,
  ) {
    return this.service.updateModule(courseId, moduleId, dto, actor);
  }

  @Delete(':courseId/modules/:moduleId')
  @Roles('INSTRUCTOR')
  deleteModule(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('moduleId', ParseIntPipe) moduleId: number,
    @CurrentUser() actor: any,
  ) {
    return this.service.deleteModule(courseId, moduleId, actor);
  }

  @Get(':courseId/announcements')
  listAnnouncements(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Query('section_id') sectionId: string | undefined,
    @CurrentUser() actor: any,
  ) {
    return this.service.listAnnouncements(
      courseId,
      actor,
      sectionId ? Number(sectionId) : undefined,
    );
  }

  @Post(':courseId/announcements')
  @Roles('INSTRUCTOR')
  createAnnouncement(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Body() dto: any,
    @CurrentUser() actor: any,
  ) {
    return this.service.createAnnouncement(courseId, dto, actor);
  }

  @Patch(':courseId/announcements/:annId')
  @Roles('INSTRUCTOR')
  updateAnnouncement(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('annId', ParseIntPipe) annId: number,
    @Body() dto: any,
    @CurrentUser() actor: any,
  ) {
    return this.service.updateAnnouncement(courseId, annId, dto, actor);
  }

  @Delete(':courseId/announcements/:annId')
  @Roles('INSTRUCTOR')
  deleteAnnouncement(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('annId', ParseIntPipe) annId: number,
    @CurrentUser() actor: any,
  ) {
    return this.service.deleteAnnouncement(courseId, annId, actor);
  }

  @Get(':courseId/outcomes')
  listOutcomes(@Param('courseId', ParseIntPipe) courseId: number) {
    return this.service.listOutcomes(courseId);
  }

  @Post(':courseId/outcomes')
  @Roles('INSTRUCTOR')
  createOutcome(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Body() dto: any,
    @CurrentUser() actor: any,
  ) {
    return this.service.createOutcome(courseId, dto, actor);
  }

  @Patch(':courseId/outcomes/:coId')
  @Roles('INSTRUCTOR')
  updateOutcome(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('coId', ParseIntPipe) coId: number,
    @Body() dto: any,
    @CurrentUser() actor: any,
  ) {
    return this.service.updateOutcome(courseId, coId, dto, actor);
  }

  @Delete(':courseId/outcomes/:coId')
  @Roles('INSTRUCTOR')
  deleteOutcome(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('coId', ParseIntPipe) coId: number,
    @CurrentUser() actor: any,
  ) {
    return this.service.deleteOutcome(courseId, coId, actor);
  }

  @Get(':courseId/co-attainment-matrix')
  @Roles('INSTRUCTOR', 'ADMIN')
  classMatrix(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Query('section_id') sectionId: string | undefined,
    @CurrentUser() actor: any,
  ) {
    return this.service.getClassCOAttainmentMatrix(
      courseId,
      actor,
      sectionId ? Number(sectionId) : undefined,
    );
  }

  @Post(':courseId/interventions')
  @Roles('INSTRUCTOR')
  recordIntervention(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Body() dto: any,
    @CurrentUser() actor: any,
  ) {
    return this.service.recordIntervention(courseId, dto, actor);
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
