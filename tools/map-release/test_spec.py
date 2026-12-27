"""Check the two dispatch formats without downloading or publishing maps."""
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
import unittest
import release


class ChecksumInputs(unittest.TestCase):
    def test_inline(self):
        self.assertEqual(release.read_spec('{"abc123":"value"}'), {"abc123":"value"})
        with self.assertRaises(ValueError):
            release.read_spec('{"abc123":"a","abc123":"b"}')

    def test_reviewed(self):
        raw = (release.HERE / 'reviewed-r46-spec.json').read_bytes()
        value = 'sha256:' + release.digest(raw)
        self.assertEqual(release.read_spec(value), release.read(raw))
        with self.assertRaisesRegex(ValueError, 'mismatch'):
            release.read_spec('sha256:' + release.digest(raw + b' '))

    def test_incomplete(self):
        with TemporaryDirectory() as tmp, patch.object(release, 'HERE', Path(tmp)):
            (Path(tmp) / 'keys.txt').write_text('abc123\ndef456\n')
            raw = b'{"abc123":"value"}'
            (Path(tmp) / 'reviewed-r46-spec.json').write_bytes(raw)
            with self.assertRaisesRegex(ValueError, 'incomplete'):
                release.read_spec('sha256:' + release.digest(raw))


if __name__ == '__main__':
    unittest.main()
