import json
import sqlite3
from pathlib import Path

database = Path('n8n_data/database.sqlite').resolve()
db = sqlite3.connect(f'file:{database.as_posix()}?mode=ro', uri=True)
for table in ('execution_entity', 'execution_data'):
    cols = [row[1] for row in db.execute(f'PRAGMA table_info({table})')]
    print(table, cols)
for row in db.execute('SELECT id, workflowId, status, startedAt, stoppedAt FROM execution_entity ORDER BY id DESC LIMIT 12'):
    print('execution', row)
for row in db.execute('SELECT executionId, data FROM execution_data ORDER BY executionId DESC LIMIT 4'):
    try:
        data = json.loads(row[1])
        if isinstance(data, list):
            print('data', row[0], 'array', len(data))
            continue
        run = data.get('resultData', {})
        error = run.get('error', {})
        print('data', row[0], 'nodes', list(run.get('runData', {})), 'error', {k:error.get(k) for k in ('message','node','description','cause') if k in error})
    except Exception as exc:
        print('data', row[0], type(exc).__name__)
