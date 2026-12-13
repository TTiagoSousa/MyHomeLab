-- Timers no quadro: a coluna pode mandar cada tarefa que entra para outra coluna (depois de N
-- dias ou na data de fim da tarefa) e cada tarefa pode ter o seu (data e hora, coluna).
ALTER TABLE "BoardState" ADD COLUMN "timerDays" INTEGER,
ADD COLUMN "timerStateId" TEXT;

ALTER TABLE "BoardTask" ADD COLUMN "timerAt" TIMESTAMP(3),
ADD COLUMN "timerBy" TEXT,
ADD COLUMN "timerStateId" TEXT;

CREATE INDEX "BoardTask_timerAt_idx" ON "BoardTask"("timerAt");
