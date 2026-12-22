"""Fuentes XML para importar en CodeWalker. Un drawable estático con color base."""
import struct
import xml.etree.ElementTree as ET

import numpy as np


def valores(padre, **campos):
    for clave, valor in campos.items():
        if isinstance(valor, str):
            ET.SubElement(padre, clave).text = valor
        elif isinstance(valor, (int, float)):
            ET.SubElement(padre, clave, value=str(valor))
        else:
            ET.SubElement(padre, clave, **dict(zip("xyzw", map(str, valor))))


def guardar(xml, ruta):
    ET.indent(xml)
    ET.ElementTree(xml).write(ruta, encoding="utf-8", xml_declaration=True)


def textura(material, ruta, usa_color):
    # El shader default.sps usa una textura incluso para colores planos.
    color = material.diffuse_color if material else (1, 1, 1, 1)
    imagen = None
    if material and material.node_tree:
        for nodo in material.node_tree.nodes:
            if nodo.type == "BSDF_PRINCIPLED":
                base = nodo.inputs["Base Color"]
                color = base.default_value
                if base.links:
                    imagen = getattr(base.links[0].from_node, "image", None)
                break
    if usa_color and not imagen:
        color = (1, 1, 1, 1)
    if imagen and imagen.has_data:
        w, h = imagen.size
        pixels = np.empty(w * h * 4, dtype=np.float32)
        imagen.pixels.foreach_get(pixels)
        rgba = pixels.reshape(h, w, 4)[::-1].copy()
    else:
        w = h = 4
        rgba = np.tile(np.array(color), (h, w, 1))
    rgb = np.clip(rgba[:, :, :3], 0, 1)
    rgba[:, :, :3] = np.where(rgb <= .0031308, rgb * 12.92, 1.055 * rgb ** (1 / 2.4) - .055)
    datos = np.clip(rgba[:, :, [2, 1, 0, 3]] * 255 + .5, 0, 255).astype(np.uint8)
    # DDS A8R8G8B8, con mipmaps hasta 1x1.
    niveles = max(w, h).bit_length()
    with ruta.open("wb") as f:
        f.write(b"DDS " + struct.pack("<31I", 124, 0x2100F, h, w, w * 4, 0, niveles,
                *([0] * 11), 32, 0x41, 0, 32, 0xff0000, 0xff00, 0xff, 0xff000000,
                0x401008, 0, 0, 0, 0))
        for _ in range(niveles):
            f.write(datos.tobytes())
            for eje in [0, 1]:
                n = datos.shape[eje] // 2
                if n:
                    a = np.arange(n) * 2
                    datos = ((datos.take(a, eje).astype(np.uint16) + datos.take(a + 1, eje)) // 2).astype(np.uint8)
    return w, h, niveles


def geometria(padre, shader, vertices, indices):
    geo = ET.SubElement(padre, "Item")
    coords = [v[:3] for v in vertices]
    valores(geo, ShaderIndex=shader, BoundingBoxMin=list(map(min, zip(*coords))),
            BoundingBoxMax=list(map(max, zip(*coords))))
    buffer = ET.SubElement(geo, "VertexBuffer")
    valores(buffer, Flags=0)
    layout = ET.SubElement(buffer, "Layout", type="GTAV1")
    for campo in ["Position", "Normal", "Colour0", "TexCoord0"]:
        ET.SubElement(layout, campo)
    lineas = []
    for v in vertices:
        lineas.append("   ".join(" ".join(map(str, grupo)) for grupo in (v[:3], v[3:6], v[6:10], v[10:])))
    valores(buffer, Data="\n" + "\n".join(lineas) + "\n")
    valores(ET.SubElement(geo, "IndexBuffer"), Data="\n" + " ".join(map(str, indices)) + "\n")


def modelo(raiz, objetos, materiales):
    item = ET.SubElement(raiz, "Item")
    valores(item, RenderMask=255, Flags=0, HasSkin=0, BoneIndex=0, Unknown1=0)
    geos = ET.SubElement(item, "Geometries")
    grupos = {}
    for objeto in objetos:
        m = objeto.data
        uv = m.uv_layers.active
        normales = m.corner_normals
        colores = m.color_attributes.active_color
        if colores is None and len(m.color_attributes):
            colores = m.color_attributes[0]
        for tri in m.loop_triangles:
            mat = m.materials[tri.material_index] if tri.material_index < len(m.materials) else None
            shader = materiales.setdefault((mat, colores is not None), len(materiales))
            vertices, indices = grupos.setdefault(shader, ({}, []))
            if len(vertices) > 65532:
                geometria(geos, shader, vertices, indices)
                vertices.clear()
                indices.clear()
            for i in tri.loops:
                pos = m.vertices[m.loops[i].vertex_index].co
                u, v = uv.data[i].uv if uv else (0, 0)
                color = (255, 255, 255, 255)
                if colores is not None:
                    j = i if colores.domain == "CORNER" else m.loops[i].vertex_index
                    color = tuple(round(255 * min(1, max(0, c))) for c in colores.data[j].color_srgb)
                vert = (*pos, *normales[i].vector, *color, u, 1 - v)
                indices.append(vertices.setdefault(vert, len(vertices)))
    for shader, (vertices, indices) in grupos.items():
        geometria(geos, shader, vertices, indices)


def exportar_gta(raiz, nombre, niveles, centro, radio):
    fuentes = raiz / "CodeWalker"
    carpeta = fuentes / nombre
    carpeta.mkdir(parents=True)
    recurso = raiz / nombre
    (recurso / "stream").mkdir(parents=True)
    (recurso / "fxmanifest.lua").write_text(
        "fx_version 'cerulean'\ngame 'gta5'\nfiles { 'stream/*.ytyp' }\ndata_file 'DLC_ITYP_REQUEST' 'stream/*.ytyp'\n")
    d = ET.Element("Drawable")
    distancia = max(80, radio.length * 40)
    valores(d, Name=nombre, BoundingSphereCenter=centro, BoundingSphereRadius=radio.length,
            BoundingBoxMin=centro-radio, BoundingBoxMax=centro+radio,
            LodDistHigh=distancia/4, LodDistMed=distancia/2, LodDistLow=distancia, LodDistVlow=distancia,
            FlagsHigh=1, FlagsMed=1, FlagsLow=1, FlagsVlow=0)
    grupo = ET.SubElement(d, "ShaderGroup")
    dic = ET.SubElement(grupo, "TextureDictionary")
    shaders = ET.SubElement(grupo, "Shaders")
    materiales = {}
    for lod, objetos in zip(["High", "Medium", "Low"], niveles):
        modelo(ET.SubElement(d, "DrawableModels" + lod), objetos, materiales)
    for (mat, usa_color), indice in materiales.items():
        tex = f"{nombre}_{indice}"
        w, h, n = textura(mat, carpeta / (tex + ".dds"), usa_color)
        valores(ET.SubElement(dic, "Item"), Name=tex, Unk32=128, Usage="DIFFUSE", UsageFlags="NOT_HALF",
                ExtraFlags=0, Width=w, Height=h, MipLevels=n, Format="D3DFMT_A8R8G8B8", FileName=tex+".dds")
        shader = ET.SubElement(shaders, "Item")
        valores(shader, Name="default", FileName="default.sps", RenderBucket=0)
        params = ET.SubElement(shader, "Parameters")
        valores(ET.SubElement(params, "Item", name="DiffuseSampler", type="Texture"), Name=tex)
    caja = ET.SubElement(d, "Bounds", type="Box")
    valores(caja, BoxMin=centro-radio, BoxMax=centro+radio, BoxCenter=centro,
            SphereCenter=centro, SphereRadius=radio.length, Margin=min(.04, min(radio)/2),
            Volume=8*radio.x*radio.y*radio.z, Inertia=[(radio.length_squared-x*x)/3 for x in radio],
            MaterialIndex=0, MaterialColourIndex=0, ProceduralId=0, RoomId=0, PedDensity=0,
            UnkFlags=0, PolyFlags=0, UnkType=1)
    guardar(d, fuentes / (nombre+".ydr.xml"))
    mapa = ET.Element("CMapTypes")
    ET.SubElement(mapa, "extensions")
    tipo = ET.SubElement(ET.SubElement(mapa, "archetypes"), "Item", type="CBaseArchetypeDef")
    valores(tipo, lodDist=distancia, flags=32, specialAttribute=0, bbMin=centro-radio, bbMax=centro+radio,
            bsCentre=centro, bsRadius=radio.length, hdTextureDist=distancia/4, name=nombre,
            textureDictionary="", clipDictionary="", drawableDictionary="", physicsDictionary=nombre,
            assetType="ASSET_TYPE_DRAWABLE", assetName=nombre)
    ET.SubElement(tipo, "extensions")
    valores(mapa, name=nombre)
    ET.SubElement(mapa, "dependencies")
    ET.SubElement(mapa, "compositeEntityTypes")
    guardar(mapa, fuentes / (nombre+".ytyp.xml"))
    (recurso / "stream" / "LEEME.txt").write_text(f"""Objeto estático experimental para GTA V / FiveM
1. Descomprime todo. En CodeWalker RPF Explorer usa Import XML con ambos archivos de CodeWalker.
   Conserva la carpeta de texturas junto al XML. Usa un RPF de trabajo.
2. Extrae {nombre}.ydr y {nombre}.ytyp ya convertidos y colócalos en esta carpeta stream.
3. Copia {nombre} a resources y añade ensure {nombre} a server.cfg.
4. Coloca el objeto por nombre ({nombre}) desde tu mapa o script.
Revisa escala, materiales, distancias y colisión de caja en el juego antes de publicar.
El XML aproxima el color base y la primera UV. Usa los GLB para editar materiales complejos.
""", encoding="utf8")
