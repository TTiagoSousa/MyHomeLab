-- AlterTable
ALTER TABLE "TodoList" ADD COLUMN     "parentId" TEXT;

-- AddForeignKey
ALTER TABLE "TodoList" ADD CONSTRAINT "TodoList_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "TodoList"("id") ON DELETE SET NULL ON UPDATE CASCADE;
