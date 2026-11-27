export async function readCsv(url: string): Promise<string> {
    const response = await fetch(url)
    if (!response.ok) {
        throw new Error(`File ${url} loading has failed: ${response.status}`)
    }

    return await response.text()
}