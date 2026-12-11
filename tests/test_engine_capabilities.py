"""The current server must satisfy the TEM page's startup capability check."""
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from tem_workbench.app.server import Workbench
from tem_workbench.storage import folder_paths


class EngineCapabilities(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.app = Workbench(folder_paths.DEFAULTS, root=Path(directory.name))
        self.addCleanup(self.app.close)

    def test_grid_capabilities_follow_runtime_worker_limits(self):
        with patch('tem_workbench.app.server.worker_count', return_value=4), \
             patch('tem_workbench.app.server.worker_limit', return_value=16):
            config = self.app.config_info()
        self.assertIs(config['parallel_grid'], True)
        self.assertEqual(config['grid_workers_default'], 4)
        self.assertEqual(config['grid_workers_max'], 16)

    @unittest.skipUnless(shutil.which('node'), 'Node is required for the browser capability contract')
    def test_current_engine_passes_actual_frontend_restart_gate(self):
        script = (Path(__file__).resolve().parents[1] / 'web' / 'app.js').read_text()
        gate = re.search(r"\$\('engine-note'\)\.hidden=Boolean\((.*?)\);", script).group(1)
        config = self.app.config_info()
        stale = {k: v for k, v in config.items() if k != 'parallel_grid'}
        result = subprocess.run(
            ['node', '-e', "const fs=require('node:fs'),vm=require('node:vm');"
             "const {gate,configs}=JSON.parse(fs.readFileSync(0,'utf8'));"
             "console.log(JSON.stringify(configs.map(config=>!!vm.runInNewContext(gate,{config}))));"],
            input=json.dumps({'gate': gate, 'configs': [config, stale]}),
            text=True, capture_output=True, check=True, timeout=10)
        self.assertEqual(json.loads(result.stdout), [True, False])


if __name__ == '__main__':
    unittest.main()
