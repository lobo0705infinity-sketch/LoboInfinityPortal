"""Exact canonical match of new staging and retained historical read-only revision."""
from release import launcher_sources,HERE,need
import hashlib
def run():
 old=(HERE.parent/'army-release/launcher-r44.lua').read_text().strip()
 new=(HERE.parent/'army-release/launcher.lua').read_text().strip()
 assert old!=new
 assert 'LOBO_ARMY_LAUNCHER_REVISION = 44' in old and 'LOBO_ARMY_LAUNCHER_REVISION = 45' in new
 assert hashlib.sha256((HERE.parent/'army-release/launcher-r44.lua').read_bytes()).hexdigest()=='cf2743aced036ecd7d557180f0cf18461cb565e743cd9c6fd4d89e69cab3be0f'
 assert launcher_sources()=={new}
 assert launcher_sources(True)=={old,new}
 assert old not in launcher_sources()
 assert old+'\n-- malicious edit' not in launcher_sources(True)
 print('Exact R44 read-only and strict R45 staging transition PASS')
if __name__=='__main__':run()
