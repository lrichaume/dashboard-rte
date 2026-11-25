import SERVER_WASM from "@perspective-dev/server/dist/wasm/perspective-server.wasm?url";
import CLIENT_WASM from "@perspective-dev/viewer/dist/wasm/perspective-viewer.wasm?url";
import perspective_viewer from "@perspective-dev/viewer";
import perspective, {type Client, type Table } from "@perspective-dev/client";

import {readCsv} from './readCsv.ts'

// Perspective initialization
const clientPromise = perspective_viewer.init({ server: fetch(SERVER_WASM), viewer: fetch(CLIENT_WASM) }).then( () => perspective.worker())


export function getClient(): Promise<Client>{
    return clientPromise
}

export async function createTable(url: string, tableName: string): Promise<Table> {
    // Reading csv
    const csvContent = await readCsv(url)
    const myClient = await getClient()
    return await myClient.table(csvContent, {name: tableName})
}