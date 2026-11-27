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

type PathAndPromise = {path: string; table: Promise<Table>}

const tableMap = new Map<string, PathAndPromise>()

const createTableHelper = async(url: string, tableName: string) =>{
    const csvContent = await readCsv(url)
    const client = await getClient() 
    return client.table(csvContent, {name: tableName})
}

export function createTable(url: string, tableName: string): Promise<Table> {
    // Checking the table doesn't exist yet
    const pathAndPromise = tableMap.get(tableName);
    if (pathAndPromise !== undefined) {
        if (pathAndPromise.path !== url){
            return Promise.reject(new Error(`Name ${tableName} is already used for file ${pathAndPromise.path} and cannot be used for ${url}. Delete the old table first.`))
        }
        return pathAndPromise.table
    }
    const entry: PathAndPromise = { path: url, table: createTableHelper(url, tableName) };
    tableMap.set(tableName, entry)
    entry.table.catch(() => tableMap.delete(tableName))
    return entry.table
}