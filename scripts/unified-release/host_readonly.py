#!/usr/bin/env python3
"""Read-only inventory for the existing Labs host. No SSH, SSM, restart or deploy."""
import argparse
import json
from pathlib import Path
import re
import sys

from launch import FILES, SERVICES, clean_env, read_operator_status, require, run


def inspect_host(project, checkout, backup_dir):
    require(sys.platform == 'linux', 'run from the existing Linux host')
    require(re.fullmatch(r'[a-z0-9][a-z0-9_-]+', project), 'invalid project')
    require(checkout.is_dir() and backup_dir.is_dir(), 'checkout or backup directory missing')
    options = [part for file in FILES for part in ('-f', file)]
    context = json.loads(run('docker', 'context', 'inspect', capture=True))
    require(len(context) == 1 and context[0]['Endpoints']['docker']['Host'] == 'unix:///var/run/docker.sock',
            'expected local Docker socket')

    def compose(*args):
        return run('docker', 'compose', '--project-name', project, *options,
                   '--profile', 'observability', *args, cwd=checkout, env=clean_env(), capture=True)

    runtime = json.loads(run('docker', 'info', '--format', '{{json .}}', capture=True))
    root = Path(runtime['DockerRootDir'])
    print(json.dumps({'checkout_sha': run('git', 'rev-parse', 'HEAD', cwd=checkout, capture=True),
                      'docker_cpu': runtime['NCPU'], 'docker_ram_bytes': runtime['MemTotal'],
                      'docker_arch': runtime['Architecture'],
                      'docker_engine': runtime['ServerVersion']}, sort_keys=True))
    for service in (*SERVICES, 'postgres'):
        container = compose('ps', '-q', service)
        require(re.fullmatch(r'[a-f0-9]{64}', container), f'expected one running {service}')
        status = run('docker', 'inspect', '--format',
                     '{{.Image}} {{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}} '
                     '{{json .NetworkSettings.Ports}}', container, capture=True)
        print(service, status)
    print(run('df', '-Pk', str(checkout), str(root), str(backup_dir), capture=True))
    print(run('docker', 'network', 'ls', '--filter', f'label=com.docker.compose.project={project}',
              '--format', '{{.Name}} {{.Driver}}', capture=True))
    for line in Path('/proc/meminfo').read_text().splitlines():
        if line.startswith(('MemAvailable:', 'MemTotal:')):
            print(line)
    print('loadavg:', Path('/proc/loadavg').read_text().strip())
    print('capacity:', json.dumps(read_operator_status(compose), sort_keys=True))
    print('PASS permitted read-only inventory; deployment permission and AWS CPU credits were not tested')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--project', required=True)
    parser.add_argument('--checkout', required=True, type=Path)
    parser.add_argument('--backup-dir', required=True, type=Path)
    args = parser.parse_args()
    inspect_host(args.project, args.checkout.resolve(), args.backup_dir.resolve())


if __name__ == '__main__':
    try:
        main()
    except (RuntimeError, OSError, KeyError, ValueError) as error:
        print(f'STOP: {error}', file=sys.stderr)
        sys.exit(1)
