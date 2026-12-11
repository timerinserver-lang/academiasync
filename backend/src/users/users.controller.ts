import {
  Body,
  Controller,
  ForbiddenException,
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
import { UsersService } from './users.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { CreateUserDto } from './dto/create-user.dto';

@ApiTags('Users and Profiles')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('users')
export class UsersController {
  constructor(private service: UsersService) {}

  @Get()
  list(@Query('role') role: string | undefined, @CurrentUser() actor: any) {
    return this.service.list(role, actor);
  }

  @Post()
  @Roles('ADMIN')
  create(@Body() dto: CreateUserDto) {
    return this.service.create(dto);
  }

  @Patch(':userId')
  @Roles('ADMIN')
  updateUser(
    @Param('userId', ParseIntPipe) userId: number,
    @Body() dto: any,
    @CurrentUser() actor: any,
  ) {
    return this.service.updateUser(userId, dto, actor);
  }

  @Patch(':userId/verify')
  @Roles('ADMIN')
  verifyStudent(
    @Param('userId', ParseIntPipe) userId: number,
    @Body() dto: any,
    @CurrentUser() actor: any,
  ) {
    return this.service.verifyStudent(userId, dto, actor);
  }

  @Put(':userId/courses')
  @Roles('ADMIN')
  syncCourses(
    @Param('userId', ParseIntPipe) userId: number,
    @Body() dto: any,
  ) {
    return this.service.syncInstructorCourses(userId, dto);
  }
}

@ApiTags('Users and Profiles')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('profiles')
export class ProfilesController {
  constructor(private service: UsersService) {}

  @Get(':userId')
  get(@Param('userId', ParseIntPipe) id: number, @CurrentUser() actor: any) {
    if (actor.role === 'STUDENT' && actor.sub !== id) {
      throw new ForbiddenException('You can only access your own profile.');
    }
    return this.service.getProfile(id);
  }

  @Patch(':userId')
  update(
    @Param('userId', ParseIntPipe) id: number,
    @Body() dto: any,
    @CurrentUser() actor: any,
  ) {
    if (actor.role !== 'ADMIN' && actor.sub !== id) {
      throw new ForbiddenException('You can only update your own profile.');
    }
    return this.service.updateProfile(id, dto);
  }
}
