import os
import unittest
from unittest.mock import patch
from uuid import uuid4

import bcrypt
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pymongo import MongoClient

from app.models.staff import initialize_staff
from app.routes import auth, users


@unittest.skipUnless(os.getenv("STAFF_TEST_PORT"), "Set STAFF_TEST_PORT to a local MongoDB test port")
class StaffTests(unittest.TestCase):
    def test_staff_access(self):
        mongo = MongoClient("127.0.0.1", int(os.environ["STAFF_TEST_PORT"]), tz_aware=True)
        db = mongo["staff_test_" + uuid4().hex]
        self.addCleanup(mongo.close)
        self.addCleanup(mongo.drop_database, db.name)
        app = FastAPI()
        app.state.db = db
        app.include_router(auth.router)
        app.include_router(users.router)
        client = TestClient(app)
        self.addCleanup(client.close)
        env = patch.dict(os.environ, JWT_SECRET=uuid4().hex, JWT_EXPIRES_IN="15m")
        env.start()
        self.addCleanup(env.stop)
        login = {"phone": "9876543210", "password": "example123"}
        db.staff_access.insert_one({
            "_id": "lavino", "version": "old", "name": "Staff", "phone": login["phone"],
            "password": bcrypt.hashpw(login["password"].encode(), bcrypt.gensalt(4)).decode(),
        })
        initialize_staff(db)
        admin = client.post("/api/auth/login", json=login).json()
        self.assertEqual(admin["user"]["role"], "admin")
        self.assertNotEqual(db.staff_access.find_one()["version"], "old")
        initialize_staff(db)
        headers = {"Authorization": "Bearer " + admin["token"]}
        path = "/api/users"
        self.assertEqual(client.post(path, json={}).status_code, 401)
        self.assertEqual(client.post(path, headers=headers, json={**login, "name": "Test", "role": "owner"}).status_code, 400)
        for index, role in enumerate(("chef", "manager", "staff")):
            data = {**login, "phone": str(9000000000 + index), "name": "Test User",
                    "role": role, "photo": "/uploads/photo.jpg"}
            created = client.post(path, headers=headers, json=data)
            self.assertEqual(created.status_code, 201)
            self.assertIsNone(created.json()["lastLogin"])
            self.assertEqual(client.post(path, headers=headers, json=data).status_code, 409)
            session = client.post("/api/auth/login", json=data).json()
            staff = {"Authorization": "Bearer " + session["token"]}
            profile = client.get(path + "/me", headers=staff).json()
            self.assertEqual(profile["role"], role)
            self.assertTrue(profile["lastLogin"])
            self.assertEqual(profile["photo"], data["photo"])
            self.assertEqual(profile["activeShop"], "main")
            me = path + "/me"
            self.assertEqual(client.patch(me, json={"activeShop": "new"}).status_code, 401)
            self.assertEqual(client.patch(me, headers=staff, json={"activeShop": "other"}).status_code, 400)
            profile = client.patch(me, headers=staff, json={"activeShop": "new", "id": "lavino"}).json()
            self.assertEqual(profile["activeShop"], "new")
            self.assertEqual(client.get(me, headers=headers).json()["activeShop"], "main")
            self.assertEqual(client.post(path, headers=staff, json=data).status_code, 403)
            refresh = {"refreshToken": session["refreshToken"]}
            self.assertEqual(client.post("/api/auth/refresh", json=refresh).json()["user"], profile)
            client.post("/api/auth/logout", json=refresh)
            self.assertEqual(client.get(path, headers=staff).status_code, 401)
            self.assertEqual(client.post("/api/auth/refresh", json=refresh).status_code, 401)
        result = client.get(path, headers=headers)
        self.assertEqual(len(result.json()), 4)
        self.assertNotIn("password", result.text)
