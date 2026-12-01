
import json
import math
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path

# 数据路径以脚本所在目录为基准，支持在其他位置运行。
OSM_FILE = Path(__file__).resolve().parent / "map.osm"

OUTPUT_DIR = OSM_FILE.parent / "output"

# ==========================================
# 2. OSM 分类规则
# ==========================================

GREEN_LANDUSE = {
    "grass", "forest", "meadow",
    "recreation_ground", "village_green",
    "allotments"
}

GREEN_LEISURE = {
    "park", "garden", "pitch",
    "nature_reserve", "playground"
}

GREEN_NATURAL = {
    "wood", "grassland", "scrub", "heath"
}

WATER_NATURAL = {"water", "wetland"}

POI_KEYS = {
    "amenity", "shop", "office",
    "tourism", "entrance"
}


def classify(tags, closed):
    """根据 OSM 标签分类"""

    if closed and tags.get("building") not in (None, "no"):
        return "buildings"

    if tags.get("highway") not in (None, "no"):
        return "roads"

    if closed and (
        tags.get("natural") in WATER_NATURAL
        or tags.get("waterway") == "riverbank"
        or tags.get("landuse") in {"reservoir", "basin"}
    ):
        return "water"

    if closed and (
        tags.get("landuse") in GREEN_LANDUSE
        or tags.get("leisure") in GREEN_LEISURE
        or tags.get("natural") in GREEN_NATURAL
    ):
        return "green_spaces"

    return None


def make_feature(osm_id, osm_kind, tags, geometry):
    """生成 GeoJSON Feature"""

    return {
        "type": "Feature",
        "properties": {
            "osm_id": str(osm_id),
            "osm_kind": osm_kind,
            "name": tags.get("name", ""),
            "tags": tags
        },
        "geometry": geometry
    }


# ==========================================
# 3. 读取 OSM XML
# ==========================================

def load_osm(path):

    nodes = {}
    ways = []
    pois = []
    relations = Counter()

    print("正在读取 OSM 文件...")

    # 使用 iterparse，避免一次性构建完整 XML 树
    context = ET.iterparse(path, events=("end",))

    for _, elem in context:

        if elem.tag == "node":

            nid = elem.get("id")
            lon = elem.get("lon")
            lat = elem.get("lat")

            if nid and lon and lat:

                xy = (float(lon), float(lat))

                if (
                    all(map(math.isfinite, xy))
                    and -180 <= xy[0] <= 180
                    and -90 <= xy[1] <= 90
                ):
                    nodes[nid] = xy

                    tags = {
                        t.get("k"): t.get("v", "")
                        for t in elem.findall("tag")
                        if t.get("k")
                    }

                    if POI_KEYS.intersection(tags):
                        pois.append(
                            make_feature(
                                nid,
                                "node",
                                tags,
                                {
                                    "type": "Point",
                                    "coordinates": list(xy)
                                }
                            )
                        )

        elif elem.tag == "way":

            wid = elem.get("id", "")

            refs = [
                nd.get("ref")
                for nd in elem.findall("nd")
            ]

            tags = {
                t.get("k"): t.get("v", "")
                for t in elem.findall("tag")
                if t.get("k")
            }

            ways.append((wid, refs, tags))

        elif elem.tag == "relation":

            tags = {
                t.get("k"): t.get("v", "")
                for t in elem.findall("tag")
                if t.get("k")
            }

            relations[tags.get("type", "unknown")] += 1

        if elem.tag in {"node", "way", "relation"}:
            elem.clear()

    return nodes, ways, pois, relations


# ==========================================
# 4. 转换为 GeoJSON
# ==========================================

def convert_osm():

    if not OSM_FILE.exists():
        raise FileNotFoundError(
            f"找不到 OSM 文件：{OSM_FILE}"
        )

    if OSM_FILE.suffix.lower() != ".osm":
        raise ValueError(
            "当前脚本仅支持 .osm XML 文件"
        )

    OUTPUT_DIR.mkdir(
        parents=True,
        exist_ok=True
    )

    nodes, ways, pois, relations = load_osm(OSM_FILE)

    features = {
        "buildings": [],
        "roads": [],
        "green_spaces": [],
        "water": [],
        "pois": pois
    }

    stats = Counter()

    print("正在提取 GIS 图层...")

    for wid, refs, tags in ways:

        closed = (
            len(refs) >= 4
            and refs[0] == refs[-1]
        )

        category = classify(tags, closed)

        if category is None:
            continue

        min_nodes = 2 if category == "roads" else 4

        if (
            len(refs) < min_nodes
            or any(ref not in nodes for ref in refs)
        ):
            stats["missing_or_invalid_nodes"] += 1
            continue

        coords = [
            list(nodes[ref])
            for ref in refs
        ]

        if category == "roads":

            # 道路保留为线
            geometry = {
                "type": "LineString",
                "coordinates": coords
            }

        else:

            # 面要素必须闭合
            if not closed:
                stats["unclosed_polygon"] += 1
                continue

            if len(set(refs[:-1])) < 3:
                stats["degenerate_polygon"] += 1
                continue

            geometry = {
                "type": "Polygon",
                "coordinates": [coords]
            }

        features[category].append(
            make_feature(
                wid,
                "way",
                tags,
                geometry
            )
        )

    # ======================================
    # 5. 保存输出文件
    # ======================================

    print("\n========== 转换结果 ==========")

    for name, items in features.items():

        geojson = {
            "type": "FeatureCollection",
            "name": name,
            "features": items
        }

        output_file = OUTPUT_DIR / f"{name}.geojson"

        with open(
            output_file,
            "w",
            encoding="utf-8"
        ) as f:

            json.dump(
                geojson,
                f,
                ensure_ascii=False,
                separators=(",", ":")
            )

        print(
            f"{name}.geojson：{len(items)} 个要素"
        )

    print("\n========== 数据检查 ==========")

    print(f"OSM 节点：{len(nodes)}")
    print(f"OSM Ways：{len(ways)}")
    print(f"跳过无效要素：{sum(stats.values())}")
    print(f"跳过原因：{dict(stats)}")

    print(
        f"未处理的 Relation：{sum(relations.values())}"
    )
    print(f"Relation 类型：{dict(relations)}")

    print("\n输出坐标系：WGS84 (EPSG:4326)")
    print("坐标顺序：经度、纬度")

    print("\n注意：")
    print("本脚本不组装 multipolygon relations。")
    print("部分复杂建筑或绿地可能遗漏。")
    print("输出图层应在 ArcGIS Pro 中检查完整性。")

    print("\n全部完成！")
    print(f"输出文件夹：{OUTPUT_DIR}")


# ==========================================
# 6. 程序入口
# ==========================================

if __name__ == "__main__":

    try:
        convert_osm()

    except Exception as e:
        print("\n转换失败：")
        print(type(e).__name__, str(e))
        raise
