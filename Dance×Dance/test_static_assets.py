import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import server


class StaticAssetTests(unittest.TestCase):
    def request(self, path):
        result = []
        handler = object.__new__(server.Handler)
        handler.path = path
        handler.reply = lambda status, body, mime=None: result.append((status, body, mime))
        handler.do_GET()
        return result[0]

    def test_preview_serves_modules_worklets_and_audio(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(server, 'ROOT', Path(directory)):
            for relative in ('party-client.mjs', 'motion.mjs', 'session.mjs', 'tracks.mjs',
                             'track-files.mjs', 'track-settings.mjs', 'track-transfer.mjs', 'ui-icons.mjs', 'controller-playlist.mjs', 'peer-file-link.mjs', 'file-relay.mjs', 'countdown.mjs', 'moves.mjs',
                             'recorder/index.html', 'recorder/app.mjs', 'recorder/style.css', 'recorder/recording.mjs', 'recorder/export.mjs', 'recorder/store.mjs',
                             'audio/audio-session.mjs', 'audio/audio-engine.mjs',
                             'training/index.html','training/test.html','training/style.css','training/windows.mjs',
                             'DanceDance-motion-model.json','mission-motion.mjs','game-model.mjs','training/recognizer.mjs',
                             'training/model.mjs','training/train.mjs','training/live.mjs','training/default-model.json',
                             'audio/scratch-worklet.mjs', 'audio/buffer-deck.mjs',
                             'audio/playback-display.mjs', 'vendor/p5.party-0.16.0.js',
                             'vendor/soundtouch-processor-2.1.1.js',
                             'assets/dj-layout.svg', 'assets/moves/scratch.png', 'assets/moves/eq.png', 'assets/moves/volume.png', 'assets/moves/tempo.png', 'music/Bad Romance.mp3'):
                target = Path(directory) / relative
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(b'public asset')
                status, body, mime = self.request('/' + relative.replace(' ', '%20') + '?v=release')
                self.assertEqual(status, 200, relative)
                self.assertEqual(body, b'public asset')
                self.assertIsNotNone(mime)

    def test_recorder_directory_opens_its_index(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(server, 'ROOT', Path(directory)):
            target = Path(directory) / 'recorder' / 'index.html'
            target.parent.mkdir()
            target.write_bytes(b'recorder page')
            self.assertEqual(self.request('/recorder/?v=release')[0:2], (200, b'recorder page'))

    def test_resolved_asset_paths_cannot_expose_private_files(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(server, 'ROOT', Path(directory)):
            root = Path(directory)
            (root / 'assets').mkdir()
            (root / 'audio').mkdir()
            for relative in ('.certificates/server.key', 'data/session.json', 'DanceDance-motion-training.json', 'server.py'):
                target = root / relative
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text('private fixture')
                self.assertEqual(self.request('/' + relative)[0], 404)
                self.assertEqual(self.request('/assets/../' + relative)[0], 404)
                self.assertEqual(self.request('/audio/%2e%2e/' + relative)[0], 404)


if __name__ == '__main__':
    unittest.main()
