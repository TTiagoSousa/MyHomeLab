import { PrismaService } from 'src/prisma/prisma.service';
import { NotificationService } from 'src/notification/notification.service';
import { NotificationKind, Role } from 'src/generated/prisma/client/client';
import { backupProblems } from './backupProblems';
import { readBackupStatus } from './readBackupStatus';
import { updatesDir } from './updateFiles';

export const BACKUP_FAILED_SUBJECT = 'system:db-backup';
export const BACKUP_OFFSITE_SUBJECT = 'system:db-backup-offsite';

/**
 * Os avisos dos dumps diários da base de dados, para cada administrador: laranja quando
 * o último falhou ou já tem mais de 36 horas, e um aviso enquanto as cópias ficarem só
 * dentro do container. Fecham-se sozinhos quando o problema passa.
 */
export async function syncBackupNotices(
  prisma: PrismaService,
  notifications: NotificationService,
): Promise<void> {
  if (!updatesDir()) return;
  const problems = backupProblems(await readBackupStatus());
  const admins = await prisma.user.findMany({
    where: { role: Role.ADMIN },
    select: { id: true },
  });
  for (const admin of admins) {
    if (problems.failed) {
      await notifications.openUserSubject({
        userId: admin.id,
        subject: BACKUP_FAILED_SUBJECT,
        kind: NotificationKind.BACKUP_FAILED,
        title: 'Backup da base de dados do MyHomeLab',
        message: problems.failed,
      });
    } else {
      await notifications.resolveUserSubject(
        admin.id,
        BACKUP_FAILED_SUBJECT,
        NotificationKind.BACKUP_FAILED,
      );
    }
    if (problems.noOffsite) {
      await notifications.openUserSubject({
        userId: admin.id,
        subject: BACKUP_OFFSITE_SUBJECT,
        kind: NotificationKind.APP_WARNING,
        title: 'Backups do MyHomeLab sem cópia fora do servidor',
        message: problems.noOffsite,
      });
    } else {
      await notifications.resolveUserSubject(
        admin.id,
        BACKUP_OFFSITE_SUBJECT,
        NotificationKind.APP_WARNING,
      );
    }
  }
}
