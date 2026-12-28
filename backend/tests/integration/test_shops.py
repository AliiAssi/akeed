from __future__ import annotations


async def test_a_shop_chooses_its_accountant(ali, person):
    rana = await person("rana", "accountant")
    assert await rana.call("GET", "/shops?month=2027-01") == []

    path = f"/shops/{ali.shop}/accountants"
    for _ in range(2):  # adding twice changes nothing
        await ali.call("POST", path, 201, json={"email": "RANA@it.test"})
    assert [a["name"] for a in await ali.call("GET", path)] == ["rana"]
    assert [s["name"] for s in await rana.call("GET", "/shops?month=2027-01")] == ["دكان الحي"]

    await ali.call("DELETE", f"{path}/{rana.id}", 204)
    await ali.call("DELETE", f"{path}/{rana.id}", 404)
    assert await rana.call("GET", "/shops?month=2027-01") == []


async def test_who_may_choose_the_accountant(ali, person):
    rana, omar = await person("rana", "accountant"), await person("omar")
    path = f"/shops/{ali.shop}/accountants"
    await ali.call("POST", path, 404, json={"email": "nobody@it.test"})
    await ali.call("POST", path, 404, json={"email": "omar@it.test"})  # a shop, not an accountant
    await omar.call("POST", path, 404, json={"email": "rana@it.test"})
    await rana.call("POST", path, 404, json={"email": "rana@it.test"})
    await ali.call("POST", path, 201, json={"email": "rana@it.test"})
    await rana.call("GET", path, 403)


async def test_the_month_of_every_client(ali, person, ai):
    rana = await person("rana", "accountant")
    omar = await person("omar", shop_name="Al Amal")
    for shop in (ali, omar):
        await shop.call("POST", f"/shops/{shop.shop}/accountants", 201, json={"email": rana.email})
    first = await ali.upload()
    await ali.upload()
    ai.answer["date"] = "2027-02-01"
    await ali.upload()
    await rana.call("POST", f"/invoices/{first['id']}/approve")

    shops = await rana.call("GET", "/shops?month=2027-01")
    counts = [(s["name"], s["received"], s["approved"], s["to_check"]) for s in shops]
    assert counts == [("Al Amal", 0, 0, 0), ("دكان الحي", 2, 1, 1)]
    await rana.call("GET", "/shops?month=january", 422)
