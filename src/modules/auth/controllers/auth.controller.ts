import { ApiTags } from '@nestjs/swagger';
import { Controller, Post, Body, UseGuards, Get } from '@nestjs/common';
import { AuthService } from '../services/auth.service';
import { LoginDto } from '../dto/login.dto';
import { RegisterDto } from '../dto/register.dto';
import { JwtAuthGuard } from '../../../shared/guards/jwt-auth.guard';
import { CurrentUser } from '../../../shared/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../../shared/types/authenticated-user';
import { LoginThrottlerGuard } from '../guards/login-throttler.guard';

@ApiTags('Autenticação')
@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @Post('register')
  async register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('login')
  @UseGuards(LoginThrottlerGuard)
  async login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  /** The signed-in user and the IANA zone of their clinic, which the screens format dates in. */
  @Get('profile')
  @UseGuards(JwtAuthGuard)
  async getProfile(@CurrentUser() user: AuthenticatedUser) {
    return { user, timeZone: await this.authService.timeZoneOf(user.clinicId) };
  }
}
