from unittest import TestCase

from fastapi import HTTPException

from app.models.menu import item_values, reference_photo_urls, set_cover_image


class MenuPreviews(TestCase):
    def test_gallery_is_display_only(self):
        values = item_values({"previewImageUrls": ["a", "b", "a"], "referenceImageUrls": ["r"]})
        set_cover_image(values)
        self.assertEqual(values["previewImageUrls"], ["a", "b"])
        self.assertEqual(values["image"], "a")
        self.assertEqual(reference_photo_urls(values), {"r"})
        self.assertFalse(reference_photo_urls({"image": "a", "previewImageUrls": ["a", "b"]}))
        with self.assertRaises(HTTPException):
            set_cover_image({"referenceImageUrls": ["b"]}, values)

    def test_legacy_cover_edit_and_removal(self):
        item = {"image": "a", "previewImageUrls": ["a", "b"], "referenceImageUrls": ["r"]}
        changes = {"image": "c"}
        set_cover_image(changes, item)
        self.assertEqual(changes["previewImageUrls"], ["c", "b"])
        changes = {"previewImageUrls": []}
        set_cover_image(changes, item)
        self.assertEqual(changes["image"], "")
        self.assertEqual(changes["imageUrls"], [])
