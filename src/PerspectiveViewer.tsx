import { useRef } from "react";

import type { HTMLPerspectiveViewerElement } from "@perspective-dev/viewer"
import "@perspective-dev/viewer"


export function PerspectiveViewer() {
    const myViewer = useRef<HTMLPerspectiveViewerElement | null>(null)
    return <perspective-viewer ref={myViewer}/>
}