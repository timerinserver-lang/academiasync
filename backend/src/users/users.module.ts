import { Module } from '@nestjs/common';
import { UsersController, ProfilesController } from './users.controller';
import { UsersService } from './users.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
@Module({ controllers: [UsersController, ProfilesController], providers: [UsersService, JwtAuthGuard, RolesGuard] })
export class UsersModule {}
