from unittest import IsolatedAsyncioTestCase
from unittest.mock import Mock, patch

from app.controllers import identify
from app.services import cake_search


class LiveScanTests(IsolatedAsyncioTestCase):
    def test_cache_refresh(self):
        self.addCleanup(cake_search.invalidate_references)
        collection = Mock()
        collection.find.return_value = []
        with patch.object(cake_search, "monotonic", return_value=10) as clock:
            first = cake_search.cached_references(collection)
            self.assertIs(first, cake_search.cached_references(collection))
            collection.find.assert_called_once()
            cake_search.invalidate_references()
            self.assertIsNot(first, cake_search.cached_references(collection))
            clock.return_value = 41
            cake_search.cached_references(collection)
            self.assertEqual(collection.find.call_count, 3)

    async def test_outline_only_skips_embedding_and_preserves_legacy_mode(self):
        scene = {"cakes": [{"crop": "YWJj"}]}
        with (
            patch.object(identify, "submitted_image", return_value=b"image"),
            patch.object(identify, "run_in_threadpool", side_effect=lambda fn, *args, **kwargs: fn(*args, **kwargs)),
            patch("app.services.cake_segmentation.segment_photo", return_value=scene),
            patch.object(identify, "identify_image", return_value={"status": "not_found", "cake": None}) as match,
        ):
            result = await identify.public_live_scan(None, None, None, outline_only=True)
            self.assertNotIn("match", result["cakes"][0])
            match.assert_not_awaited()
            result = await identify.public_live_scan(None, None, None)
            match.assert_awaited_once_with(None, None, b"abc")
            self.assertEqual(result["cakes"][0]["match"]["status"], "not_found")
