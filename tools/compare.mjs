import { strict as assert } from "node:assert"
import { readFileSync } from "node:fs"
import { execFileSync } from "node:child_process"

const { instance } = await WebAssembly.instantiate(readFileSync("build/strata.wasm"))
const api = instance.exports
const ptr = api.blood_alloc(256, 8)
const image = Buffer.from(api.memory.buffer, ptr, 256)
const run = (...args) => execFileSync(".tools/blood", ["run", "--", ...args], {
    encoding: "utf8", stdio: ["ignore", "pipe", "pipe"]
}).trim()

for (const name of ["wrap", "torn", "full"]) {
    const source = readFileSync(`examples/${name}.hex`, "utf8").trim()
    for (const budget of [0, 1, 15, 16, 63, 64, 65, 79, 80]) {
        image.write(source, "hex")
        const result = api.append_image(ptr, 256, 7, 65535, 4012, budget)
        const expected = run("append", source, 7, 65535, 4012, budget)
        assert.equal(image.toString("hex"), expected)
        assert.equal(result, budget === 80 ? 0 : 1)
        const rows = run("inspect", expected).split("\n").slice(2).reverse()
        for (const [age, row] of rows.entries()) {
            const [address, ...fields] = row.split(" ").map(Number)
            assert.equal(api.address_at_age(ptr, 256, age), address)
            fields.forEach((value, i) => assert.equal(api.page_field(ptr + address, 16, i), value))
        }
    }
}
console.log("27 native and wasm images agree")
