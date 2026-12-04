import { SetMetadata } from '@nestjs/common';
export const ROLES_KEY = 'roles';
export type Role = 'ADMIN' | 'INSTRUCTOR' | 'STUDENT';
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
