import { Module } from '@nestjs/common';
import { TodoModule } from 'src/todo/todo.module';
import { NotificationModule } from 'src/notification/notification.module';
import { BoardController } from './board.controller';
import { BoardService } from './board.service';
import { BoardWorkService } from './board-work.service';

@Module({
  imports: [TodoModule, NotificationModule],
  controllers: [BoardController],
  providers: [BoardService, BoardWorkService],
  exports: [BoardService, BoardWorkService],
})
export class BoardModule {}
