import { FACE_MESH_TRIANGULATION } from '$lib/utils/FaceTriangulation';
import { FACE_MESH_UVS } from '$lib/utils/FaceUVs';

export const FACE_VERTEX_COUNT = 468;
export const FACE_TRIANGLE_COUNT = FACE_MESH_TRIANGULATION.length / 3;
export const FACE_TOPOLOGY_ID = 'mediapipe-face-mesh-468';
export const FACE_TOPOLOGY_VERSION = 1;

export const FACE_INDICES = new Uint16Array(FACE_MESH_TRIANGULATION);
export const FACE_UVS = FACE_MESH_UVS;

if (FACE_TRIANGLE_COUNT !== 880 || FACE_UVS.length !== FACE_VERTEX_COUNT * 2) {
	throw new Error('Unexpected MediaPipe face topology');
}
