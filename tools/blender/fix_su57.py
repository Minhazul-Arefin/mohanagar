# prop.py --pre fix-up for the Su-57: the file holds two copies, a low-detail one parked 8 m below the
# mid-detail one. Keep the mid-detail jet and its cockpit.
import bpy
low = bpy.data.collections.get('Su57_Low')
if low:
    for o in list(low.objects): bpy.data.objects.remove(o, do_unlink=True)
