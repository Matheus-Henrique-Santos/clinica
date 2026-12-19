import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ThrottlerModule } from '@nestjs/throttler';
import { appConfig } from '../../config';
import { User } from './entities/user.entity';
import { AuthService } from './services/auth.service';
import { AuthController } from './controllers/auth.controller';
import { JwtStrategy } from './strategies/jwt.strategy';
import {
  LoginThrottlerGuard,
  PasswordThrottlerGuard,
} from './guards/login-throttler.guard';

@Module({
  imports: [
    TypeOrmModule.forFeature([User]),
    PassportModule,
    // Only the routes that take a password use it (login and change); the rest
    // of the API is behind a token. LOGIN_RATE_LIMIT attempts per minute, 10 by default.
    ThrottlerModule.forRoot({
      throttlers: [
        {
          name: 'login',
          ttl: 60_000,
          limit: () => appConfig().auth.loginRateLimit,
        },
      ],
    }),
    JwtModule.registerAsync({
      useFactory: () => ({
        secret: appConfig().jwt.secret,
        signOptions: { expiresIn: appConfig().jwt.expiresIn },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtStrategy,
    LoginThrottlerGuard,
    PasswordThrottlerGuard,
  ],
  exports: [AuthService],
})
export class AuthModule {}
