def shop_status(database):
    settings = database.shop_settings.find_one({"_id": "lavino"}, {"isOpen": 1})
    return {"isOpen": True if settings is None else settings["isOpen"]}


def set_shop_status(database, is_open):
    database.shop_settings.update_one({"_id": "lavino"}, {"$set": {"isOpen": is_open}}, upsert=True)
    return {"isOpen": is_open}
