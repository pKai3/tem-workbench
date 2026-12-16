import copy
import unittest

from tem_workbench.segmentation.memory import feature_planes, study_estimates, training_estimate
from tem_workbench.segmentation.store import settings


class MemoryEstimateTests(unittest.TestCase):
    def setUp(self):
        self.image = dict(id='image', width=4096, height=3072)
        self.draft = dict(settings=settings({}), classes=['A', 'B', 'C'], revision=1, strokes=[
            dict(points=[[1, 1], [100, 100]], stroke_width=2, class_index=0)])
        self.runtime = dict(memory_gb=8, threads=10)

    def estimate(self, **cfg):
        draft = copy.deepcopy(self.draft)
        draft['settings'].update(cfg)
        return training_estimate([(self.image, draft)], self.runtime)

    def test_grayscale_feature_planes_match_fiji(self):
        expected = dict(Gaussian_blur=5, Sobel_filter=6, Hessian=41,
                        Difference_of_gaussians=7, Membrane_projections=7,
                        Variance=5, Mean=5, Minimum=5, Maximum=5, Median=5,
                        Laplacian=5, Structure=17, Entropy=17, Neighbors=33)
        for name, count in expected.items():
            with self.subTest(name=name):
                self.assertEqual(feature_planes(settings(dict(enabled_features=[name]))), count)
        self.assertEqual(feature_planes(settings({})), 62)
        self.assertEqual(feature_planes(settings(dict(minimum_sigma=2, maximum_sigma=8))), 40)
        self.assertEqual(feature_planes(settings(dict(enabled_features=['Gaussian_blur'], minimum_sigma=.5, maximum_sigma=2))), 4)

    def test_large_image_known_eight_gb_failure_is_below_range(self):
        estimate = self.estimate()
        self.assertTrue(estimate['available'])
        self.assertGreater(estimate['lower_gb'], 8)
        self.assertLessEqual(estimate['lower_gb'], 16)
        self.assertGreater(estimate['upper_gb'], estimate['lower_gb'])
        self.assertLessEqual(estimate['upper_gb'], 17)

    def test_pixels_features_phases_and_parallel_scratch_increase_range(self):
        original = self.estimate()
        self.assertLess(self.estimate(maximum_sigma=4)['upper_gb'], original['upper_gb'])
        self.assertLess(self.estimate(enabled_features=['Gaussian_blur'])['upper_gb'], original['upper_gb'])
        self.image['width'] //= 2
        small = self.estimate()
        self.assertLess(small['upper_gb'], original['upper_gb'])
        self.image['width'] *= 2
        self.draft['classes'] *= 4
        self.assertGreater(self.estimate()['upper_gb'], original['upper_gb'])
        self.draft['classes'] = ['A', 'B', 'C']
        self.runtime['threads'] = 2
        fewer_threads = self.estimate()
        self.assertLess(fewer_threads['upper_gb'], original['upper_gb'])
        self.assertGreater(fewer_threads['upper_gb'], original['upper_gb'] / 2,
                           'Threads do not each hold an entire feature matrix')

    def test_pooling_uses_largest_image_and_accumulates_labels(self):
        one = self.estimate()
        second = dict(self.image, id='second', width=2048)
        two = training_estimate([(self.image, self.draft), (second, self.draft)], self.runtime)
        self.assertEqual(two['labelled_samples'], one['labelled_samples'] * 2)
        self.assertEqual(two['largest_pixels'], one['largest_pixels'])
        self.assertLess(two['upper_gb'], one['upper_gb'] * 1.1)
        self.draft['strokes'] *= 200
        self.assertGreater(self.estimate(trees=1000)['upper_gb'], self.estimate(trees=100)['upper_gb'])

    def test_unsupported_estimates_are_not_zero_or_safe(self):
        self.assertFalse(training_estimate([], self.runtime)['available'])
        self.assertFalse(self.estimate(enabled_features=['Neighbors'], minimum_sigma=.5)['available'])
        self.assertFalse(self.estimate(enabled_features=['Unrecognised'])['available'])
        self.image['width'] = 0
        self.assertFalse(self.estimate()['available'])

    def test_status_estimates_only_training_rows_and_changes_invalidate(self):
        workflows = [dict(classifier_rows=[dict(id='row', training_images=['image']),
                                          dict(id='saved', source='saved'),
                                          dict(id='missing', training_images=['gone'])])]
        def calculate():
            return study_estimates(workflows, [self.image], {'image': self.draft}, self.runtime)
        before = calculate()
        self.assertNotIn('saved', before)
        self.assertFalse(before['missing']['available'])
        self.draft['revision'] += 1
        self.assertNotEqual(before['row']['fingerprint'], calculate()['row']['fingerprint'])
        self.image['removed_from_study_at'] = 1
        self.assertFalse(calculate()['row']['available'])


if __name__ == '__main__': unittest.main()
