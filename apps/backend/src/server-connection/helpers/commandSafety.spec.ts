import { classifyCommand } from './commandSafety';

describe('classifyCommand', () => {
  it.each([
    'df -h',
    'cat /etc/os-release',
    'journalctl -u nginx -n 50',
    'pct list',
    'pct exec 113 -- df -h',
    'docker ps -a',
    'systemctl status forgejo',
    'ls -la /var/log | grep error | tail -n 20',
    'sudo free -m',
    `pct exec 103 -- docker inspect --format '{{.Name}} | {{range .Mounts}}{{.Source}} -> {{.Destination}}; {{end}}' coolify`,
    'grep -E "a|b" /etc/hosts',
    'qm guest cmd 101 network-get-interfaces',
    'dpkg-query -W grub-common shim-signed systemd pve-manager',
    'qm guest exec 101 -- df -h /var/www/nextcloud',
    'qm guest exec 101 --timeout 60 -- runuser -u www-data -- php /var/www/nextcloud/occ status',
    'qm guest exec 101 --timeout 120 -- runuser -u www-data -- php /var/www/nextcloud/occ app:update --showonly',
    'qm guest exec 101 -- runuser -u www-data -- php /var/www/nextcloud/occ db:schema:check',
    'qm guest exec 101 -- runuser -u www-data -- php /var/www/nextcloud/occ log:file',
    'qm guest exec 101 -- tail -n 40 /var/www/nextcloud-data/nextcloud.log',
  ])('"%s" só lê', (command) => {
    expect(classifyCommand(command)).toBe('read');
  });

  it.each([
    '',
    'rm -rf /tmp/x',
    'pct resize 113 rootfs +5G',
    'systemctl restart nginx',
    'apt upgrade -y',
    'tail -f /var/log/syslog',
    'cat a > b',
    'df -h; reboot',
    'echo $(whoami)',
    'find / -name x -delete',
    'pct exec 113 -- rm -rf /data',
    'ls | xargs rm',
    'cat "sem fim',
    'echo "$(reboot)"',
    'cat "`reboot`"',
    "grep 'x' a > b",
    'qm guest cmd 101 fsfreeze-freeze',
    'qm guest exec 101 -- rm -rf /',
    'qm guest exec 101 df -h',
    'qm guest exec 101 --timeout 300 -- runuser -u www-data -- php /var/www/nextcloud/occ app:update calendar',
    'qm guest exec 101 -- runuser -u www-data -- php /var/www/nextcloud/occ maintenance:mode --on',
    'qm guest exec 101 -- runuser -u www-data -- php /var/www/nextcloud/occ upgrade',
    'runuser -u www-data -- rm -rf /var/www',
    'sed -i s/a/b/ /etc/x.conf',
    'sed -n 18,80p -i /etc/x',
    "sed -n '1w /tmp/x' /etc/x",
    'forgejo --version --config x',
  ])('"%s" altera', (command) => {
    expect(classifyCommand(command)).toBe('write');
  });

  it.each([
    'pct exec 113 -- /usr/local/bin/forgejo --version',
    'pct exec 113 -- sed -n 18,80p /etc/forgejo/app.ini',
    "sed -n '$p' /var/log/syslog",
    'nginx -V',
  ])('"%s" só lê', (command) => {
    expect(classifyCommand(command)).toBe('read');
  });

  it.each([
    'ss -K dst 192.0.2.10',
    'ss -tnK',
    'ss --kill state established',
    'find /var/log -fprint0 /tmp/lista',
    'find / -name x -fls /tmp/l',
    'tree -o /tmp/arvore /etc',
    'uniq /etc/hosts /tmp/out',
  ])('"%s" escreve', (command) => {
    expect(classifyCommand(command)).toBe('write');
  });

  it.each([
    'ss -tlnp',
    'find /etc -name "*.conf"',
    'tree -L 2 /etc',
    'uniq -c /tmp/a',
  ])('"%s" só lê', (command) => {
    expect(classifyCommand(command)).toBe('read');
  });

  it.each([
    'zpool events -v',
    'zpool events zfs_pool',
    'lvs',
    'vgs -o +vg_free',
    'pvs',
    'pveam list local',
    'fdisk -l /dev/sdd',
    'sfdisk -l /dev/sdd',
    'sgdisk -p /dev/sdd',
    'parted -l',
    'parted -s /dev/sdd print',
    'ntfsls /dev/sdd1',
    'hdparm -I /dev/sda',
    'udevadm info --query=all --name=/dev/sdd',
    'blockdev --getsize64 /dev/sdd',
    'postconf -n',
    'postconf relayhost',
    'proxmox-backup-manager datastore list',
    'pct exec 129 -- proxmox-backup-manager versions',
    'pct exec 129 -- passwd -S root',
    'chage -l root',
    'curl -sk https://192.168.1.45:8007',
    'curl -s -m 5 -H Accept:text/html -X GET http://192.0.2.1/',
  ])('"%s" só lê (discos, LVM, PBS)', (command) => {
    expect(classifyCommand(command)).toBe('read');
  });

  it.each([
    'zpool events -c',
    'fdisk /dev/sdd',
    'sgdisk --zap-all /dev/sdd',
    'sgdisk -n 1:0:0 /dev/sdd',
    'parted -s /dev/sdd mklabel gpt',
    'hdparm --security-erase x /dev/sda',
    'blockdev --setro /dev/sdd',
    'postconf -e relayhost=[smtp.example.com]:587',
    'postconf relayhost=x',
    'proxmox-backup-manager datastore create usb /mnt/usb',
    'pveam download local debian-13',
    'passwd root',
    'curl -d x=1 http://192.0.2.1/',
    'curl -X POST http://192.0.2.1/',
    'curl -o /tmp/x http://192.0.2.1/',
    'curl -sko /tmp/x http://192.0.2.1/',
  ])('"%s" escreve (discos, LVM, PBS)', (command) => {
    expect(classifyCommand(command)).toBe('write');
  });

  it.each([
    'cat "\\"";rm -rf /tmp/x;cat "\\""',
    'cat a\\;rm -rf /tmp/x',
    'sort -o/etc/passwd x',
    'sort -uo /etc/passwd x',
    'sort --outp=/etc/passwd x',
    'date 010100002030',
    'date -us 2030-01-01',
    'ip netns exec ns rm -rf /',
    'ip -batch /tmp/cmds',
    'ip -b /tmp/cmds',
    'hostname --file=/x',
    'hostname novo-nome',
    'smartctl -a --test=long /dev/sda',
    'smartctl -a -t long /dev/sda',
    'smartctl -a --smart=off /dev/sda',
    "curl -w '%output{/etc/x}' http://192.0.2.1/",
    'docker exec --workdir /tmp ls rm -rf /',
    'docker exec -u root c rm -rf /',
    'docker exec --privileged c ls',
    'dmesg -Tc',
    'journalctl --vacuum-s=1M',
    'tail -fn 20 /var/log/syslog',
    'ss -tnK',
    'file -C -m /tmp/x',
  ])('"%s" escreve (bypasses da auditoria)', (command) => {
    expect(classifyCommand(command)).toBe('write');
  });

  it.each([
    'date',
    'date -u +%s',
    "date -d 'yesterday' +%F",
    'hostname -I',
    'hostname',
    'ip -br a',
    'ip -4 addr show',
    'smartctl -a /dev/sda',
    'smartctl -H -d sat /dev/sda',
    'docker exec -it c ls /app',
    'docker exec -w /app c cat x.json',
    'sort -k2 -n /tmp/a',
    'journalctl -u nginx --since today',
    'dmesg -T --level=err',
    'ss -tunlp',
  ])('"%s" continua a só ler', (command) => {
    expect(classifyCommand(command)).toBe('read');
  });

  it('2>&1 e 2>/dev/null não contam como redireção', () => {
    expect(classifyCommand('df -h 2>&1')).toBe('read');
    expect(classifyCommand('ls /root 2>/dev/null')).toBe('read');
  });
});
