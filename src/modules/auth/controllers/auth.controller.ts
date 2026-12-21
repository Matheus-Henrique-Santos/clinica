import { ApiTags } from '@nestjs/swagger';
import {
  Controller,
  Post,
  Body,
  UseGuards,
  Get,
  HttpCode,
} from '@nestjs/common';
import { AuthService } from '../services/auth.service';
import { LoginDto } from '../dto/login.dto';
import { RegisterDto } from '../dto/register.dto';
import { JwtAuthGuard } from '../../../shared/guards/jwt-auth.guard';
import { CurrentUser } from '../../../shared/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../../shared/types/authenticated-user';
import {
  LoginThrottlerGuard,
  PasswordThrottlerGuard,
} from '../guards/login-throttler.guard';
import { ChangePasswordDto } from '../dto/change-password.dto';
import { AllowTemporaryPassword } from '../../../shared/decorators/allow-temporary-password.decorator';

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
  @AllowTemporaryPassword()
  @UseGuards(JwtAuthGuard)
  async getProfile(@CurrentUser() user: AuthenticatedUser) {
    return { user, timeZone: await this.authService.timeZoneOf(user.clinicId) };
  }

  /** Ends every other session; the answer has the token this one goes on with. */
  @Post('password')
  @HttpCode(200)
  @AllowTemporaryPassword()
  @UseGuards(JwtAuthGuard, PasswordThrottlerGuard)
  changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.authService.changePassword(user.id, dto);
  }
}
