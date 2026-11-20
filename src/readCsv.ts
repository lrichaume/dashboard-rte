export async function readCsv(url: string): Promise<string> {
    const response = await fetch(url)
    if (!response.ok) {
        throw new Error(`Le fichier ${url} n'a pas pu être lu avec l'erreur : ${response.status}`)
    }

    return await response.text()
}