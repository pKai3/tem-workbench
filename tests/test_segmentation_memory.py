import copy
import unittest

from tem_workbench.segmentation.memory import feature_planes, study_estimates, training_estimate, application_estimate, preparation_estimates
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

    def test_application_uses_target_dimensions_and_saved_model(self):
        model = dict(settings=settings({}), classes=['A', 'B', 'C'], model_bytes=1024*1024)
        large = application_estimate(self.image, model, self.runtime)
        small = application_estimate(dict(self.image, width=512, height=512), model, self.runtime)
        self.assertGreater(large['lower_gb'], 8)
        self.assertLess(small['upper_gb'], 8)
        self.assertEqual(large['feature_planes'], 62)
        # Arbitrary annotation/editor settings on the target are not model inputs.
        self.image.update(strokes=[], settings=dict(enabled_features=['Gaussian_blur']))
        self.assertEqual(application_estimate(self.image, model, self.runtime), large)
        model['settings']['enabled_features'] = ['Gaussian_blur']
        self.assertLess(application_estimate(self.image, model, self.runtime)['upper_gb'], large['upper_gb'])
        model['model_bytes'] *= 1000
        self.assertGreater(application_estimate(self.image, model, self.runtime)['upper_gb'], large['upper_gb'])
        del model['model_bytes']
        self.assertFalse(application_estimate(self.image, model, self.runtime)['available'])

    def test_prepare_plans_for_large_targets_before_training_and_for_saved_models(self):
        small = dict(id='small', name='Training', width=512, height=512)
        target = dict(self.image, name='Larger target')
        rows = [dict(id='planned', training_images=['small'], apply_images=['image']),
                dict(id='saved', source='saved', classifier_id='family', model_ref={'artifact':'model'}, training_images=[], apply_images=['image'])]
        model = dict(ref={'artifact':'model'}, settings=settings({}), classes=['A','B','C'], model_bytes=1024)
        result = preparation_estimates([dict(classifier_rows=rows)], [small,target], {'small':self.draft}, self.runtime,
                                       [dict(id='family',versions=[model])])
        self.assertGreater(result['planned']['lower_gb'], 8)
        self.assertEqual(result['planned']['target_name'], 'Larger target')
        self.assertTrue(result['planned']['planned'])
        self.assertFalse(result['saved']['planned'])
        self.assertEqual(result['saved']['largest_pixels'], 4096*3072)


if __name__ == '__main__': unittest.main()
