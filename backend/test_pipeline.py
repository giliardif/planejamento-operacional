import os
import unittest
from unittest.mock import patch, MagicMock
from fastapi.testclient import TestClient
from backend.main import app


class PipelineTest(unittest.TestCase):
    client = TestClient(app)

    def test_disabled_without_explicit_synthetic_opt_in(self):
        with patch.dict(os.environ, {}, clear=True), patch('psycopg.connect') as connect:
            self.assertFalse(self.client.get('/api/v1/pipeline').json()['enabled'])
            self.assertEqual(self.client.post('/api/v1/pipeline').status_code, 503)
            connect.assert_not_called()

    def run_with_rows(self, rows):
        conn = MagicMock()
        cursor = conn.__enter__.return_value.cursor.return_value.__enter__.return_value
        cursor.fetchone.side_effect = rows
        settings = {'PLANNING_MANUAL_PIPELINE': 'public-synthetic', 'PLANNING_ETL_URL': 'private-test-url'}
        with patch.dict(os.environ, settings), patch('psycopg.connect', return_value=conn):
            result = self.client.post('/api/v1/pipeline', json={'date': '2099-01-01', 'sql': 'ignored'})
        return result, cursor

    def test_real_commit_before_success_and_fixed_date(self):
        result, cursor = self.run_with_rows([(True,), (False,), (2,)])
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json()['days_inserted'], 2)
        self.assertNotEqual(result.json()['scenario_date'], '2099-01-01')
        args = cursor.execute.call_args.args
        self.assertEqual(args[0], 'SELECT planning_control.run_daily(%s::date,%s::text)')
        self.assertEqual(args[1][1], 'manual:' + result.json()['scenario_date'])

    def test_repeat_does_not_run_etl_again(self):
        result, cursor = self.run_with_rows([(True,), (True,)])
        self.assertEqual(result.json()['days_inserted'], 0)
        self.assertTrue(result.json()['already_ran'])
        self.assertFalse(any('run_daily' in call.args[0] for call in cursor.execute.call_args_list))

    def test_busy_is_conflict(self):
        result, cursor = self.run_with_rows([(False,)])
        self.assertEqual(result.status_code, 409)
        self.assertEqual(cursor.execute.call_count, 2)

    def test_database_errors_do_not_report_success_or_leak_secrets(self):
        with patch.dict(os.environ, {'PLANNING_MANUAL_PIPELINE':'public-synthetic', 'PLANNING_ETL_URL':'private-test-url'}), patch('psycopg.connect',side_effect=Exception('secret password')):
            result = self.client.post('/api/v1/pipeline')
        self.assertEqual(result.status_code, 503)
        self.assertNotIn('secret', result.text)
