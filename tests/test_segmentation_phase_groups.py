import copy
import unittest

from tests import test_segmentation_archives as archive_tests
from tem_workbench.segmentation.store import Store
from tem_workbench.segmentation.workflows import Workflows


class PhaseGroupTests(unittest.TestCase):
    setUp = archive_tests.StudyArchiveTests.setUp

    def save(self, **changes):
        return Workflows(self.store).update_phase_group('p1', 'Study', {
            'revision': 0, 'group_name': 'Material', 'phases': ['Beta', 'Alpha'], **changes})

    def test_persistent_study_setting_leaves_native_artifacts_unchanged(self):
        folder = self.store.folder(self.sid)
        before = {p: p.read_bytes() for p in folder.rglob('*') if p.is_file()}
        result = self.save()
        fresh = Store(self.root/'config.json')
        record = Workflows(fresh).records()[0]
        self.assertEqual(record['phase_groups'], result['phase_groups'])
        self.assertEqual(record['phase_groups'][0]['phases'], ['Beta', 'Alpha'])
        self.assertEqual(record['phase_groups_revision'], 1)
        self.assertEqual(before, {p: p.read_bytes() for p in before})
        self.assertEqual(self.store.version(self.sid, self.vid)[1]['classes'], ['Beta', 'Alpha'])

    def test_revision_validation_and_explicit_removal(self):
        for fields in [dict(phases=['Beta']), dict(phases=['Beta','Beta']),
                       dict(phases=['Beta','Absent']), dict(group_name='Alpha')]:
            with self.assertRaises(ValueError): self.save(**fields)
        result = self.save(); group_id = result['group_id']
        snapshot = copy.deepcopy(self.store.index)
        with self.assertRaisesRegex(ValueError, 'another window'): self.save()
        with self.assertRaisesRegex(ValueError, 'already has'): self.save(revision=1)
        self.assertEqual(self.store.index, snapshot)
        renamed = self.save(revision=1, group_id=group_id, group_name='Both phases')
        self.assertEqual(renamed['phase_groups'][0]['name'], 'Both phases')
        removed = self.save(revision=2, group_id=group_id, remove=True)
        self.assertEqual(removed['phase_groups'], [])
        self.assertEqual(self.store.version(self.sid,self.vid)[1]['classes'], ['Beta','Alpha'])

    def test_union_counts_overlap_once_and_retains_component_statistics(self):
        group_id = self.save()['group_id']; workflow = Workflows(self.store)
        result = workflow.phase_group_summary(self.sid,self.vid,group_id,{'Beta':69,'Alpha':29})
        self.assertEqual(result['selected_area_percent'],100)
        self.assertEqual([p['selected_area_percent'] for p in result['phases']], [100,100])
        result = workflow.phase_group_summary(self.sid,self.vid,group_id,{'Beta':71,'Alpha':31})
        self.assertEqual(result['selected_area_percent'],0)
        for cuts in [{'Beta':70}, {'Beta':float('nan'),'Alpha':29}]:
            with self.assertRaises(ValueError): workflow.phase_group_summary(self.sid,self.vid,group_id,cuts)
        with self.assertRaisesRegex(ValueError, 'changed'): workflow.phase_group_summary(self.sid,self.vid,group_id,{'Beta':69,'Alpha':29},revision=0)
        with self.assertRaises(ValueError): workflow.phase_group_summary(self.sid,self.vid,'another-study-group',{'Beta':69,'Alpha':29})

    def test_study_archive_retains_group_definition(self):
        result = self.save()
        self.archives.export('p1','Study',self.zip,{})
        imported = self.archives.import_study(self.zip,'p2')
        image = self.store.study(imported['images'][0])
        record = Workflows(self.store).get(image)
        self.assertEqual(record['phase_groups'], result['phase_groups'])
        self.assertEqual(record['phase_groups_revision'], 1)
