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


    def test_active_only(self):
        keys=release.active_keys()
        retired=release.read((release.HERE/'retired-top40.json').read_bytes())
        self.assertEqual(len(keys),132)
        self.assertEqual(len(retired),14)
        self.assertFalse(set(keys).intersection(retired))
        with patch.object(release,'download',side_effect=AssertionError('unexpected payload fetch')):
            for k in retired:
                with self.assertRaises(ValueError):
                    release.plan(dict.fromkeys(keys),'a'*40,{k:'b'*64})
        with TemporaryDirectory() as tmp:
            d=Path(tmp)
            for k in keys+list(retired):
                (d/(k+'.json')).touch()
            self.assertEqual(release.collection_keys(d),keys)
            (d/(keys[0]+'.json')).unlink()
            with self.assertRaises(ValueError):
                release.collection_keys(d)


if __name__ == '__main__':
    unittest.main()
