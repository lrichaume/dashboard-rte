import { useEffect, useRef } from "react";

import "@perspective-dev/viewer"
import "@perspective-dev/viewer-datagrid"
import "@perspective-dev/viewer-charts"
import "@perspective-dev/viewer/dist/css/themes.css"
import type { Client } from "@perspective-dev/client";

import { getClient } from "./perspective.ts";

type ViewerProps = { tableName : string}

export function PerspectiveViewer({tableName} : ViewerProps) {
    const containerRef = useRef<HTMLDivElement | null>(null)

    useEffect(() => {
        let cancelled = false
        const viewerContainer = containerRef.current
        if (viewerContainer === null) 
            return

        const viewer = document.createElement("perspective-viewer")
        viewer.style.height = "100%"
        viewerContainer.appendChild(viewer)

        const loadTable = async(client:Client) => {
            if (cancelled) return
            await viewer.load(client)
            if (cancelled) return
            await viewer.restore({table: tableName})
            if (cancelled) return
        }

        getClient().then(loadTable)
            .catch(e => console.error(e))

        return () => {
            cancelled = true
            viewer.remove()
            viewer.delete().catch(e => console.error(e))
        }

    }, [tableName])

    return (
        <>
            <div ref={containerRef} className="viewerContainer"/>
        </>
    )
}